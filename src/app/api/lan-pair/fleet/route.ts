/**
 * @module LanPairFleetRoute
 * @description Server-side proxy for a ground station's fleet routes
 * (`/api/v1/ground-station/fleet/*`): the member table and the operations on
 * it. An HTTPS Mission Control on the operator's own network cannot fetch a
 * plain-HTTP station, so the call is relayed here, as the other
 * `/api/lan-pair/*` routes do.
 *
 * The browser POSTs `{ host, apiKey, method, path, query?, body? }`. `path` is
 * matched against the fixed list below, so the caller contributes a device id
 * and never a route. The public join route is not on it: a drone joins its
 * station itself.
 *
 * @license GPL-3.0-only
 */

import type { NextRequest } from "next/server";
import { FLEET_BASE, fleetTimeoutMs, type FleetMethod } from "@/lib/api/ground-station/fleet-request";
import { checkAgentHost, proxyError, proxyToAgent, readJsonEnvelope } from "../_proxy";
import { isValidPeerDeviceId } from "../_peer-device-id";

export const runtime = "nodejs";

/** The whole paths served, with the methods each takes. */
const FIXED: Readonly<Record<string, readonly FleetMethod[]>> = {
  members: ["GET"],
  invite: ["GET", "POST", "DELETE"],
  focus: ["POST", "DELETE"],
  tier: ["POST"],
  select: ["POST"],
  rebalance: ["POST"],
};

/** The methods `path` takes, or null for a path this proxy does not serve. */
function methodsOf(path: string): readonly FleetMethod[] | null {
  if (Object.hasOwn(FIXED, path)) return FIXED[path];
  const [head, id, action, ...rest] = path.split("/");
  if (head === "reserved") return /^\d{1,3}$/.test(id) && action === undefined ? ["DELETE"] : null;
  if (head !== "members" || !isValidPeerDeviceId(id) || rest.length > 0) return null;
  if (action === undefined) return ["PUT", "DELETE"];
  return action === "move" || action === "restart-video" ? ["POST"] : null;
}

/** A released focus names its lease in the query, and a removal can be forced.
 * No other call has one. */
function queryOf(path: string, method: FleetMethod, raw: unknown): string {
  if (method !== "DELETE" || typeof raw !== "object" || raw === null) return "";
  const { device_id: deviceId, holder, force } = raw as Record<string, unknown>;
  if (path.startsWith("members/")) return force === "true" ? "?force=true" : "";
  if (path !== "focus") return "";
  return `?${new URLSearchParams({ device_id: String(deviceId ?? ""), holder: String(holder ?? "") })}`;
}

export async function POST(req: NextRequest) {
  const env = await readJsonEnvelope(req);
  if ("reject" in env) return env.reject;
  const { payload } = env;
  const host = checkAgentHost(payload.host);
  if ("reject" in host) return host.reject;

  const path = typeof payload.path === "string" ? payload.path : "";
  const methods = methodsOf(path);
  if (!methods) return proxyError(400, "bad_path", "path must be a ground station fleet route");
  const method = methods.find((m) => m === payload.method);
  if (!method) return proxyError(405, "method_not_allowed", `This method is not allowed on ${path}`);

  const { body } = payload;
  if (body !== undefined && (typeof body !== "object" || body === null || Array.isArray(body))) {
    return proxyError(400, "bad_body", "The body must be a JSON object");
  }

  return proxyToAgent({
    target: host.target,
    path: `${FLEET_BASE}/${path}${queryOf(path, method, payload.query)}`,
    method,
    apiKey: String(payload.apiKey ?? "").trim(),
    json: method === "POST" || method === "PUT" ? body : undefined,
    timeoutMs: fleetTimeoutMs(method, path),
  });
}
