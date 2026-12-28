/**
 * @module lib/api/ground-station/fleet-request
 * @description Sends one call to a ground station's fleet routes. A station
 * this page can fetch is called directly; a plain-HTTP one a secure page cannot
 * fetch goes through Mission Control's own `/api/lan-pair/fleet` proxy. In demo
 * mode the simulated station the demo installs answers instead, so every screen
 * drives the same calls there.
 * @license GPL-3.0-only
 */

import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { AGENT_SERVICE_RESTART_CLIENT_TIMEOUT_MS, withTimeoutSignal } from "@/lib/agent/agent-client/timeout";
import { viaSameOriginProxy } from "@/lib/nodes/target-reach";
import { isDemoMode } from "@/lib/utils";
import { GS_FETCH_TIMEOUT_MS, gsRequest, type RequestContext } from "./request";

/** The prefix every fleet route shares. */
export const FLEET_BASE = "/api/v1/ground-station/fleet";

/** How much longer the page waits than Mission Control's own proxy, so the
 * proxy's reason arrives instead of a bare timeout. */
const PROXY_MARGIN_MS = 2000;

/** How long the station may take over a call, for the page and for Mission
 * Control's proxy. Each bound is a little over the station's own, so the page
 * hears how an operation ended instead of calling it failed while it runs. A
 * member table later than its bound is no use to a one-second poll. */
export function fleetTimeoutMs(method: FleetMethod, path: string): number {
  if (path === "members") return 5000;
  if (path.endsWith("/restart-video")) return AGENT_SERVICE_RESTART_CLIENT_TIMEOUT_MS;
  // The station answers a move between radio groups within 50 s.
  if (path.endsWith("/move")) return 55_000;
  // It asks up to 24 drones one after another, 8 s each.
  if (path === "rebalance") return 200_000;
  // It waits up to 25 s for the drone to give up the fleet's key.
  if (method === "DELETE" && path.startsWith("members/")) return 30_000;
  return GS_FETCH_TIMEOUT_MS;
}

export type FleetMethod = "GET" | "POST" | "PUT" | "DELETE";

export interface FleetCall {
  method: FleetMethod;
  /** The route below {@link FLEET_BASE}, without a leading slash. */
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  /** Let the call finish after its page is gone. */
  keepalive?: boolean;
}

/** Answers a call as the simulated station at `baseUrl`; throws what a refusal
 * throws. */
export type DemoFleetStation = (baseUrl: string, call: FleetCall) => unknown;

let demoStation: DemoFleetStation | null = null;

/** Install (or clear) the simulated stations. Called only by the demo. */
export function setDemoFleetStation(station: DemoFleetStation | null): void {
  demoStation = station;
}

export async function fleetRequest<T>(ctx: RequestContext, call: FleetCall): Promise<T> {
  // DEMO-MODE BRANCH (gated on isDemoMode, real fleets unaffected).
  if (isDemoMode()) {
    if (!demoStation) throw new Error("The demo ground station is not loaded yet");
    return demoStation(ctx.baseUrl, call) as T;
  }
  const { method, path, query, body, keepalive } = call;
  if (!viaSameOriginProxy(ctx.baseUrl)) {
    const suffix = query ? `?${new URLSearchParams(query)}` : "";
    const init: RequestInit = { method, keepalive };
    if (body !== undefined) init.body = JSON.stringify(body);
    return gsRequest<T>(ctx, `${FLEET_BASE}/${path}${suffix}`, init, fleetTimeoutMs(method, path));
  }
  const res = await fetch("/api/lan-pair/fleet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ host: ctx.baseUrl, apiKey: ctx.apiKey ?? undefined, method, path, query, body }),
    keepalive,
    signal: withTimeoutSignal(fleetTimeoutMs(method, path) + PROXY_MARGIN_MS),
  });
  if (!res.ok) throw new AgentHttpError(res.status, await res.text().catch(() => ""));
  return (await res.json()) as T;
}
