/**
 * @module stores/ground-station/fleet-members-store
 * @description The fleet each ground station last reported: which link carries
 * every drone, what it streams and how the station's radios are doing. Keyed by
 * the ground station's device id, fed by `FleetMembersBridge`.
 *
 * A station that could not be read keeps its last table, marked stale: one
 * failed poll says nothing about its fleet. A drone has left the fleet only
 * when a table that is not stale omits it. A row whose values did not change
 * keeps its identity from one table to the next.
 *
 * `watch()` is called by a screen that shows live fleet figures; the bridge
 * polls every second while one is open and slowly otherwise.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { resolveLocalAgentForDrone } from "@/lib/agent/resolve-agent";
import type { FleetMember, FleetMembers } from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { isDemoMode } from "@/lib/utils";

export interface GroundFleet {
  doc: FleetMembers;
  /** When `doc` was read, epoch ms. */
  fetchedAt: number;
  /** The last read failed; `doc` is the one from `fetchedAt`. */
  stale: boolean;
}

export type FleetByGround = Readonly<Record<string, GroundFleet>>;

interface FleetMembersState {
  byGround: FleetByGround;
  /** Open screens that show live fleet figures. */
  watchers: number;
  /** Replace one station's table. Null (it could not be read) keeps the last
   * one and marks it stale. */
  setGround: (groundDeviceId: string, doc: FleetMembers | null) => void;
  /** Put a member the station just answered with into its table. */
  putMember: (groundDeviceId: string, member: FleetMember) => void;
  /** Put the drone a station just selected into its table. */
  putSelected: (groundDeviceId: string, deviceId: string | null) => void;
  /** Drop the tables of ground stations not in `groundDeviceIds`. */
  retainGrounds: (groundDeviceIds: ReadonlySet<string>) => void;
  /** Ask for live figures; returns the release. */
  watch: () => () => void;
}

function shallowSame(a: object, b: object): boolean {
  return Object.entries(a).every(([key, value]) => value === (b as Record<string, unknown>)[key]);
}

/** `next`, reusing each row of `last` that says the same. */
function shareRows(next: FleetMembers, last: FleetMembers): FleetMembers {
  const before = new Map(last.members.map((m) => [m.device_id, m]));
  const members = next.members.map((row) => {
    const old = before.get(row.device_id);
    return old && shallowSame(row.video, old.video) && shallowSame({ ...row, video: old.video }, old) ? old : row;
  });
  return { ...next, members };
}

export const useFleetMembersStore = create<FleetMembersState>((set) => ({
  byGround: {},
  watchers: 0,
  setGround(groundDeviceId, doc) {
    set((s) => {
      const last = s.byGround[groundDeviceId];
      if (doc === null && (!last || last.stale)) return s;
      const next =
        doc === null
          ? { ...last, stale: true }
          : { doc: last ? shareRows(doc, last.doc) : doc, fetchedAt: Date.now(), stale: false };
      return { byGround: { ...s.byGround, [groundDeviceId]: next } };
    });
  },
  putMember(groundDeviceId, member) {
    set((s) => {
      const last = s.byGround[groundDeviceId];
      if (!last) return s;
      const members = last.doc.members.map((m) => (m.device_id === member.device_id ? member : m));
      return { byGround: { ...s.byGround, [groundDeviceId]: { ...last, doc: { ...last.doc, members } } } };
    });
  },
  putSelected(groundDeviceId, deviceId) {
    set((s) => {
      const last = s.byGround[groundDeviceId];
      if (!last) return s;
      return { byGround: { ...s.byGround, [groundDeviceId]: { ...last, doc: { ...last.doc, selected: deviceId } } } };
    });
  },
  retainGrounds(groundDeviceIds) {
    set((s) => {
      const kept = Object.entries(s.byGround).filter(([id]) => groundDeviceIds.has(id));
      return kept.length === Object.keys(s.byGround).length ? s : { byGround: Object.fromEntries(kept) };
    });
  },
  watch() {
    set((s) => ({ watchers: s.watchers + 1 }));
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      set((s) => ({ watchers: s.watchers - 1 }));
    };
  },
}));

/** Keep the fleet figures live while the calling screen is mounted. */
export function useFleetMembersWatch(enabled = true): void {
  useEffect(() => (enabled ? useFleetMembersStore.getState().watch() : undefined), [enabled]);
}

const contexts = new Map<string, RequestContext>();

/**
 * Where requests to a ground station's fleet routes go, or null when this
 * browser is not paired with it. The same object while the address and key are
 * unchanged, so an effect may depend on it.
 */
export function fleetContext(groundDeviceId: string): RequestContext | null {
  // The simulated stations answer in the browser, each under its own name.
  const station = isDemoMode()
    ? { agentUrl: `mock://${groundDeviceId}`, apiKey: null }
    : resolveLocalAgentForDrone(groundDeviceId);
  if (!station) return null;
  const last = contexts.get(groundDeviceId);
  if (last?.baseUrl === station.agentUrl && last.apiKey === station.apiKey) return last;
  const ctx = { baseUrl: station.agentUrl, apiKey: station.apiKey };
  contexts.set(groundDeviceId, ctx);
  return ctx;
}

/** A drone's row at the ground station that carries it. */
export interface FleetMemberRef {
  groundDeviceId: string;
  member: FleetMember;
  ctx: RequestContext;
}

/** The station and row of `deviceId`. A drone two stations list belongs to the
 * one that has a link to it. */
function findMember(byGround: FleetByGround, deviceId: string): Omit<FleetMemberRef, "ctx"> | null {
  let idle: Omit<FleetMemberRef, "ctx"> | null = null;
  for (const groundDeviceId in byGround) {
    const member = byGround[groundDeviceId].doc.members.find((m) => m.device_id === deviceId);
    if (!member) continue;
    if (member.bearer !== "none") return { groundDeviceId, member };
    idle ??= { groundDeviceId, member };
  }
  return idle;
}

/** The fleet row of a drone now, or null when no paired station lists it. */
export function memberOf(deviceId: string): FleetMemberRef | null {
  const found = findMember(useFleetMembersStore.getState().byGround, deviceId);
  const ctx = found && fleetContext(found.groundDeviceId);
  return found && ctx && { ...found, ctx };
}

/** {@link memberOf} for a component; follows the poll. */
export function useFleetMember(deviceId: string | null): FleetMemberRef | null {
  const member = useFleetMembersStore((s) => (deviceId ? (findMember(s.byGround, deviceId)?.member ?? null) : null));
  // The row changes with every table that carries it, so it also dates the lookup.
  return useMemo(() => (member ? memberOf(member.device_id) : null), [member]);
}
