"use client";

/**
 * @module ground-station/use-gs-poll
 * @description The one polling loop every node-hardware tab uses.
 *
 * A fixed `setInterval` queues overlapping requests onto an agent that is
 * already slow, which is exactly the load that made it slow. This re-arms a
 * `setTimeout` once each request settles, so there is at most one request in
 * flight and later responses can never land out of order. The interval counts
 * from the start of a request, so a reading keeps its rate whatever the answer
 * takes; a slow node still gets half the interval to itself. The cadence is
 * fixed: a node that stops answering is retried at the same interval, so a
 * rebooted ground station is noticed on the next tick. A hidden document
 * costs nothing.
 *
 * The callback is held in a ref written from an effect (never during render —
 * a discarded concurrent render would leave the ref pointing at a URL that was
 * never committed), so a caller may pass an inline closure. It also gets
 * `live()`: false once the node changed or the page left, when a late answer
 * must not be stored.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import {
  groundStationApiFromAgent,
  type GroundStationApi,
} from "@/lib/api/ground-station-api";

/**
 * Poll a node through the client `resolveApi` builds from its connection.
 * `resolveApi` returns null in demo mode and with no agent URL, which makes
 * the poll a no-op so the demo-seeded store renders untouched. It must be a
 * stable (module-level) function.
 */
export function useAgentPoll<Api>(
  agentUrl: string | null,
  apiKey: string | null,
  baseMs: number,
  run: (api: Api, live: () => boolean) => Promise<void>,
  resolveApi: (agentUrl: string | null, apiKey: string | null) => Api | null,
): void {
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  useEffect(() => {
    const api = resolveApi(agentUrl, apiKey);
    // Gating on the CLIENT rather than the raw URL is what stops a demo
    // session fetching the non-HTTP `mock://demo` forever.
    if (!api) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      if (cancelled) return;
      const startedAt = performance.now();
      if (!document.hidden) {
        try {
          await runRef.current(api, () => !cancelled);
        } catch {
          // The store each loader writes owns the operator-visible error.
        }
      }
      if (!cancelled) timer = setTimeout(tick, Math.max(baseMs / 2, baseMs - (performance.now() - startedAt)));
    };

    void tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [agentUrl, apiKey, baseMs, resolveApi]);
}

export function useGroundStationPoll(
  agentUrl: string | null,
  apiKey: string | null,
  baseMs: number,
  run: (api: GroundStationApi, live: () => boolean) => Promise<void>,
  /** Builds the client from the connection. The Mesh & RX surface passes
   * `meshApiFromAgent`, which serves the in-memory demo mesh client in demo.
   * Must be a stable (module-level) function. */
  resolveApi: (
    agentUrl: string | null,
    apiKey: string | null,
  ) => GroundStationApi | null = groundStationApiFromAgent,
): void {
  useAgentPoll(agentUrl, apiKey, baseMs, run, resolveApi);
}
