/**
 * @module stores/ground-station/fleet-slots-store
 * @description The fleet slot table each LAN-paired ground station last
 * reported, keyed by the ground station's device id. Fed by
 * `RelayedDroneBridge`'s poll; read by the relayed MAVLink session (which
 * waits for a drone's system id before dialing), the relayed video funnel
 * (which only labels the served slot's video as that drone's) and the node
 * notices (system id collisions, relay credential state).
 *
 * A ground station that could not be read keeps its last table, marked stale:
 * one failed poll says nothing about its fleet. "No slot row" means "not
 * known" while no table was read, or the one held is stale; only a table that
 * is not stale shows a drone has left the fleet.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { FleetSlotRow } from "@/lib/api/ground-station/types";

export interface GroundFleetSlots {
  slots: readonly FleetSlotRow[];
  fetchedAt: number;
  /** The last read failed; the table is the one from `fetchedAt`. */
  stale: boolean;
}

interface FleetSlotsState {
  byGround: Readonly<Record<string, GroundFleetSlots>>;
  /** Replace one ground station's table. Null (it could not be read) keeps
   * the last one and marks it stale. */
  setGroundSlots: (groundDeviceId: string, slots: readonly FleetSlotRow[] | null) => void;
  /** Drop the tables of ground stations not in `groundDeviceIds`. */
  retainGrounds: (groundDeviceIds: ReadonlySet<string>) => void;
}

export const useFleetSlotsStore = create<FleetSlotsState>((set) => ({
  byGround: {},
  setGroundSlots(groundDeviceId, slots) {
    set((s) => {
      const last = s.byGround[groundDeviceId];
      if (slots === null && (!last || last.stale)) return s;
      const next =
        slots === null ? { ...last, stale: true } : { slots, fetchedAt: Date.now(), stale: false };
      return { byGround: { ...s.byGround, [groundDeviceId]: next } };
    });
  },
  retainGrounds(groundDeviceIds) {
    set((s) => {
      const kept = Object.entries(s.byGround).filter(([id]) => groundDeviceIds.has(id));
      return kept.length === Object.keys(s.byGround).length ? s : { byGround: Object.fromEntries(kept) };
    });
  },
}));

/** The slot row a ground station holds for `droneDeviceId`, or null when that
 * station's table is unknown or does not list the drone. */
export function slotRowFor(
  byGround: Readonly<Record<string, GroundFleetSlots>>,
  groundDeviceId: string,
  droneDeviceId: string,
): FleetSlotRow | null {
  return byGround[groundDeviceId]?.slots.find((r) => r.device_id === droneDeviceId) ?? null;
}

/** The MAVLink system ids two or more of a station's slots share. */
export function conflictingSystemIds(slots: readonly FleetSlotRow[]): number[] {
  const ids = new Set<number>();
  for (const row of slots) {
    if (row.system_id_conflict && row.fc_system_id !== null) ids.add(row.fc_system_id);
  }
  return [...ids].sort((a, b) => a - b);
}
