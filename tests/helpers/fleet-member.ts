import type { FleetMember, FleetMembers } from "@/lib/api/ground-station/fleet-members";

/** A drone on the station's hotspot, streaming both of its streams. */
export function fleetMember(slot: number, over: Partial<FleetMember> = {}): FleetMember {
  const id = String(slot).padStart(2, "0");
  return {
    slot,
    device_id: `drone-00${id}`,
    name: `Drone ${slot}`,
    bearer: "wifi",
    ap_id: "a",
    via_router: false,
    group: null,
    link_note: null,
    moving: false,
    signal_dbm: -58,
    rx_mbps: 120,
    retry_pct: 1,
    tier: "grid",
    tier_pinned: false,
    focus: false,
    armed: false,
    battery_pct: 80,
    system_id: slot,
    system_id_conflict: false,
    detections_hz: 10,
    last_seen_ms: 1,
    video: {
      grid_path: `d${id}-grid`,
      main_path: `d${id}-main`,
      grid_kbps: 800,
      main_kbps: null,
      last_frame_age_ms: 40,
    },
    ...over,
  };
}

export function fleetTable(...members: FleetMember[]): FleetMembers {
  return {
    v: 1,
    selected: null,
    summary: { drones: members.length, wifi: members.length, rtl: 0, offline: 0, focus_used: 0, focus_max: 4 },
    hotspots: [],
    router: null,
    radio_groups: [],
    members,
    reserved: [],
  };
}
