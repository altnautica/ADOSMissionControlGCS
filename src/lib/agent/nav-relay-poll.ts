/**
 * @module nav-relay-poll
 * @description The follow state and follow events of a drone reached only
 * through its ground station's radio relay. The relay carries single requests,
 * never a socket, over the lane telemetry shares, so only those two entries of
 * `GET /api/v1/nav/status` are asked for: faster while a follow runs, slower
 * while it idles, and backing off while nothing answers. The pilot's state is
 * not among them, so flight commands keep the path they have.
 *
 * @license GPL-3.0-only
 */

import { reachTransport, type NodeAgentReach } from "@/lib/plugins/node-agent-reach";
import { useNavStreamStore } from "@/stores/nav-stream-store";

import { ingestNavStatus } from "./nav-stream";

/** Time between polls while a follow runs. */
export const RELAY_FOLLOW_POLL_MS = 500;
/** Time between polls while it idles: inside the follow's own stale window. */
export const RELAY_IDLE_POLL_MS = 1000;
/** Slowest a poll nothing answers gets. */
export const RELAY_POLL_CEILING_MS = 5000;
/** Deadline of one poll. */
const POLL_TIMEOUT_MS = 4000;

const STATUS_PATH = "/api/v1/nav/status?kinds=follow,follow_event";

/** Poll `droneId` over `reach` until the returned function runs, which also
 * clears the drone's feed. */
export function connectRelayNavPoll(droneId: string, reach: NodeAgentReach): () => void {
  const { base, fetch } = reachTransport(reach);
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitMs = RELAY_IDLE_POLL_MS;

  const read = async (): Promise<boolean> => {
    try {
      const res = await fetch(
        `${base}${STATUS_PATH}`,
        { headers: { "X-ADOS-Key": reach.apiKey }, signal: abort.signal },
        POLL_TIMEOUT_MS,
      );
      const body: unknown = res.ok ? await res.json() : null;
      return !abort.signal.aborted && ingestNavStatus(droneId, body, Date.now());
    } catch {
      return false;
    }
  };

  const round = async () => {
    const ok = await read();
    if (abort.signal.aborted) return;
    const store = useNavStreamStore.getState();
    store.setTransport(droneId, ok ? "poll" : null);
    if (ok) {
      const phase = store.byDrone[droneId]?.follow?.data.phase ?? "idle";
      waitMs = phase === "idle" ? RELAY_IDLE_POLL_MS : RELAY_FOLLOW_POLL_MS;
    } else {
      waitMs = Math.min(waitMs * 2, RELAY_POLL_CEILING_MS);
    }
    timer = setTimeout(() => void round(), waitMs);
  };
  void round();

  return () => {
    abort.abort();
    clearTimeout(timer);
    useNavStreamStore.getState().clear(droneId);
  };
}
