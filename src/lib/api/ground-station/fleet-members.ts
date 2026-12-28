/**
 * @module lib/api/ground-station/fleet-members
 * @description The ground station's fleet: which link carries each drone, what
 * it streams, and the operations that change either. One request to the station
 * covers every drone; Mission Control never talks to a member directly.
 *
 * @license GPL-3.0-only
 */

import type { InviteNetwork, RouterView } from "@/lib/agent/agent-api.generated";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { fleetRequest } from "./fleet-request";
import type { RequestContext } from "./request";

/** The Wi-Fi a join file is for, and the operator's router as the fleet sees it. */
export type { InviteNetwork, RouterView };

/** How much video a drone sends, from least to most. */
export type VideoTier = "thumb" | "low" | "grid" | "main";

/** The link that carries a drone's traffic to the ground station. */
export type Bearer = "wifi" | "rtl" | "none";

/** One hotspot radio. A value the station could not read is null. */
export interface HotspotView {
  id: string;
  iface: string | null;
  bssid: string | null;
  channel: number;
  width_mhz: number;
  standard: string;
  up: boolean;
  /** Why the radio is not up. */
  error: string | null;
  stations: number | null;
  max_stations: number;
  /** Share of the last two seconds the channel was busy, 0-100. */
  busy_pct: number | null;
}

export interface RadioAdapterView {
  id: string;
  role: "rxtx" | "rx";
  up: boolean;
}

/** One channel of the long-range radio and the adapters on it. */
export interface RadioGroupView {
  id: string;
  channel: number;
  adapters: RadioAdapterView[];
  drones: number;
  busy_pct: number | null;
  loss_pct: number | null;
}

export interface MemberVideo {
  /** The `/whep` camera name of the always-on stream, null while there is none. */
  grid_path: string | null;
  /** The `/whep` camera name of the full-quality stream. */
  main_path: string | null;
  grid_kbps: number | null;
  main_kbps: number | null;
  last_frame_age_ms: number | null;
}

export interface FleetMember {
  slot: number;
  device_id: string;
  name: string;
  bearer: Bearer;
  /** The id of the hotspot radio it is on; null on the router. */
  ap_id: string | null;
  /** It registered over the operator's router, not over the hotspot. */
  via_router: boolean;
  /** The long-range radio group it is on. */
  group: string | null;
  /** Why it is on that link, or what is wrong with the other one, in words for
   *  the operator; null while there is nothing to say. */
  link_note: string | null;
  /** It is changing its radio group, whoever asked for it. */
  moving: boolean;
  signal_dbm: number | null;
  rx_mbps: number | null;
  retry_pct: number | null;
  tier: VideoTier;
  tier_pinned: boolean;
  focus: boolean;
  armed: boolean | null;
  /** Charge left, 0-100. */
  battery_pct: number | null;
  system_id: number | null;
  system_id_conflict: boolean;
  detections_hz: number | null;
  last_seen_ms: number | null;
  video: MemberVideo;
}

export interface FleetSummary {
  drones: number;
  wifi: number;
  rtl: number;
  offline: number;
  focus_used: number;
  focus_max: number;
}

/** The slot of a removed drone that did not confirm: it still has the fleet's
 * radio key, so nobody else gets the slot until an operator releases it. */
export interface ReservedSlot {
  slot: number;
  device_id: string;
  name: string;
  /** Why it did not confirm, in words for the operator. */
  reason: string;
  removed_at_ms: number;
}

export interface FleetMembers {
  v: number;
  /** The drone the station's own cockpit, controller and screens follow: the
   *  operator's choice, else the only drone; null with several and none chosen. */
  selected: string | null;
  summary: FleetSummary;
  hotspots: HotspotView[];
  /** Null while no router is switched on. */
  router: RouterView | null;
  radio_groups: RadioGroupView[];
  /** Every registered drone, in slot order. */
  members: FleetMember[];
  reserved: ReservedSlot[];
}

/** The join file a drone needs; the station returns it once, when minted. */
export interface JoinFile {
  v: number;
  ssid: string;
  psk: string;
  country: string;
  gs_device_id: string;
  gs_addr: string;
  /** The station's public key as hex, which the drone's join is sealed to. */
  gs_key: string;
  token: string;
  /** Unix seconds. */
  expires_at: number;
  max_uses: number;
}

/** The live join invite, without its secrets. */
export interface FleetInvite {
  active: boolean;
  expires_at: number | null;
  uses: number;
  max_uses: number;
  joined: { device_id: string; name: string; slot: number; at_ms: number }[];
}

export interface FocusResult {
  device_id: string;
  granted: boolean;
  tier: VideoTier;
  /** Why it was refused, in words for the operator. */
  reason: string | null;
  /** The drones that lost focus to make room. */
  released: string[];
}

export interface RebalanceResult {
  moved: string[];
  skipped_armed: string[];
}

export interface RemoveResult {
  removed: boolean;
  /** The drone gave up the fleet's key. Otherwise its slot is reserved. */
  confirmed: boolean;
  reason: string | null;
}

const member = (deviceId: string) => `members/${encodeURIComponent(deviceId)}`;

export const getFleetMembers = (ctx: RequestContext) =>
  fleetRequest<FleetMembers>(ctx, { method: "GET", path: "members" });

export const renameFleetMember = (ctx: RequestContext, deviceId: string, name: string) =>
  fleetRequest<FleetMember>(ctx, { method: "PUT", path: member(deviceId), body: { name } });

/** Remove a drone. The station refuses one it cannot ask (`E_DRONE_NOT_HEARD`)
 * unless `force` is set, which reserves its slot. */
export const removeFleetMember = (ctx: RequestContext, deviceId: string, force = false) =>
  fleetRequest<RemoveResult>(ctx, {
    method: "DELETE",
    path: member(deviceId),
    ...(force && { query: { force: "true" } }),
  });

/** Free the slot of a removed drone that never confirmed. */
export const releaseReservedSlot = (ctx: RequestContext, slot: number) =>
  fleetRequest<{ released: boolean }>(ctx, { method: "DELETE", path: `reserved/${slot}` });

/** Move a drone to another hotspot radio (`ap_id`) or radio group (`group`). */
export const moveFleetMember = (ctx: RequestContext, deviceId: string, to: { ap_id: string } | { group: string }) =>
  fleetRequest<{ moved: boolean; reason: string | null }>(ctx, {
    method: "POST",
    path: `${member(deviceId)}/move`,
    body: to,
  });

/** Restart a drone's video. */
export const restartFleetVideo = (ctx: RequestContext, deviceId: string) =>
  fleetRequest<{ restarted: boolean }>(ctx, { method: "POST", path: `${member(deviceId)}/restart-video` });

/** Raise a drone to full quality while `holder` keeps renewing. */
export const focusFleetMember = (ctx: RequestContext, deviceId: string, holder: string, ttlS: number) =>
  fleetRequest<FocusResult>(ctx, {
    method: "POST",
    path: "focus",
    body: { device_id: deviceId, holder, ttl_s: ttlS },
  });

/** Give up `holder`'s focus. Outlives a closing page. */
export const releaseFleetFocus = (ctx: RequestContext, deviceId: string, holder: string) =>
  fleetRequest<{ released: boolean }>(ctx, {
    method: "DELETE",
    path: "focus",
    query: { device_id: deviceId, holder },
    keepalive: true,
  });

/** Have the station's own cockpit, controller and screens follow a drone, or
 *  nobody. While the station's controller flies an armed drone this is refused
 *  without `confirm`; see {@link asksToLeaveSticks}. */
export const selectFleetDrone = (ctx: RequestContext, deviceId: string | null, confirm = false) =>
  fleetRequest<{ device_id: string | null }>(ctx, { method: "POST", path: "select", body: { device_id: deviceId, confirm } });

/** Whether a refused selection asks for a confirmation. */
export function asksToLeaveSticks(err: unknown): boolean {
  if (!(err instanceof AgentHttpError) || err.status !== 409) return false;
  try {
    return JSON.parse(err.body)?.detail?.error?.code === "E_STICKS_IN_USE";
  } catch {
    return false;
  }
}

/** Fix a drone's tier, or hand it back to the quality controller with null. */
export const setFleetTier = (ctx: RequestContext, deviceId: string, tier: Exclude<VideoTier, "main"> | null) =>
  fleetRequest<FleetMember>(ctx, { method: "POST", path: "tier", body: { device_id: deviceId, tier } });

export const rebalanceFleet = (ctx: RequestContext) =>
  fleetRequest<RebalanceResult>(ctx, { method: "POST", path: "rebalance" });

/** Mint a join file for one of the station's two Wi-Fi networks; any earlier
 * file stops working. */
export const mintFleetInvite = (ctx: RequestContext, network: InviteNetwork, hours = 24, maxUses = 24) =>
  fleetRequest<JoinFile>(ctx, { method: "POST", path: "invite", body: { hours, max_uses: maxUses, network } });

export const getFleetInvite = (ctx: RequestContext) =>
  fleetRequest<FleetInvite>(ctx, { method: "GET", path: "invite" });

export const revokeFleetInvite = (ctx: RequestContext) =>
  fleetRequest<{ revoked: boolean }>(ctx, { method: "DELETE", path: "invite" });
