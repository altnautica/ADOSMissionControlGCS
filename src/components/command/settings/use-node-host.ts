"use client";

/**
 * @module command/settings/use-node-host
 * @description What kind of machine the node runs on.
 *
 * The agent reports it on `/api/status` as `host_kind`: `"appliance"` on a
 * dedicated box, `"personal"` on a laptop or desktop somebody also uses. A
 * personal ground station has no access point, no HDMI kiosk and no status
 * panel, so Mission Control does not offer those pages for one.
 *
 * Null until the node has said so: an unread or unrecognised kind is unknown.
 * Pages treat unknown like a dedicated box, because showing a laptop settings
 * it never applies is recoverable while hiding a real box's is not.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";

import { timedFetch } from "@/lib/agent/agent-client/timeout";
import { nodeFetchInit } from "@/lib/nodes/target-reach";
import { useNodeDirectAgent } from "./use-node-direct-agent";

/** The kind of machine an agent is installed on. */
export type HostKind = "appliance" | "personal";

/** The host kind in a status body, or null when it does not say. */
export function parseHostKind(body: unknown): HostKind | null {
  const kind = body && typeof body === "object" ? (body as Record<string, unknown>).host_kind : null;
  return kind === "personal" || kind === "appliance" ? kind : null;
}

/**
 * @param nodeDeviceId The device id of the node the page is rendered for.
 * @returns Its host kind, from its own `/api/status`. Null while the read is in
 *   flight, when there is no direct connection, or on any failure.
 */
export function useNodeHostKind(nodeDeviceId: string | null): HostKind | null {
  const transport = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = transport?.agentUrl ?? null;
  const apiKey = transport?.apiKey ?? null;
  // Keyed by the URL it was read from, so a node switch never shows the
  // previous node's answer while the new read is in flight.
  const [read, setRead] = useState<{ url: string; kind: HostKind | null } | null>(null);

  useEffect(() => {
    // The simulated agent has no HTTP address to ask.
    if (!agentUrl?.startsWith("http")) return;
    let cancelled = false;
    const url = `${agentUrl.replace(/\/$/, "")}/api/status`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers["X-ADOS-Key"] = apiKey;
    timedFetch(url, nodeFetchInit(url, { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!cancelled) setRead({ url: agentUrl, kind: parseHostKind(body) });
      })
      .catch(() => {
        if (!cancelled) setRead({ url: agentUrl, kind: null });
      });
    return () => {
      cancelled = true;
    };
  }, [agentUrl, apiKey]);

  return read && read.url === agentUrl ? read.kind : null;
}
