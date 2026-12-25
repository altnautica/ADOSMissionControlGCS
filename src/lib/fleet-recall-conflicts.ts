/**
 * How high each aircraft of a fleet recall comes back, and which of them would
 * meet over the same point at the same height.
 *
 * Every return goes out at once and nothing on the flight controllers keeps
 * two of them apart, so the operator reads each return height, and the pairs
 * that share a home and a height, before confirming. A swarm layers the
 * heights by slot; the height shown is always the one the aircraft itself
 * reports, never the layer it was meant to get. It informs only: a recall is
 * never blocked.
 *
 * @module fleet-recall-conflicts
 * @license GPL-3.0-only
 */

import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { haversineDistance } from "@/lib/geo/distance";
import { rtlCruiseAltitude } from "@/lib/mission/rtl-target";
import { profileFromVehicleInfo } from "@/lib/mission/plan-profile";
import { readReturnAltitude } from "@/lib/mission/return-altitude";
import { useDroneManager } from "@/stores/drone-manager";
import { useSwarmBeaconStore } from "@/stores/swarm-beacon-store";
import { useTelemetryStore } from "@/stores/telemetry-store";

/** Homes closer than this are the same landing place, metres. */
export const SHARED_HOME_M = 10;
/** Return heights closer than this do not separate two aircraft, metres. */
export const SHARED_RETURN_HEIGHT_M = 5;

/** One aircraft's return: where it lands and how high it comes back. */
export interface RecallReturn {
  name: string;
  /** Its swarm slot, null outside a swarm. */
  slot: number | null;
  /** Null while it has not reported one. */
  home: { lat: number; lon: number } | null;
  /** Return height above home, metres; null when it cannot be read. */
  heightM: number | null;
}

export interface RecallConflict {
  a: string;
  b: string;
  /** The lower of the two return heights, metres above home. */
  heightM: number;
}

/** Every pair sharing a home and a return height. An aircraft with either one
 * unknown is in no pair. */
export function recallConflicts(returns: readonly RecallReturn[]): RecallConflict[] {
  const known = returns.flatMap(({ name, home, heightM }) =>
    home !== null && heightM !== null ? [{ name, home, heightM }] : [],
  );
  return known.flatMap((a, i) =>
    known
      .slice(i + 1)
      .filter(
        (b) =>
          haversineDistance(a.home.lat, a.home.lon, b.home.lat, b.home.lon) < SHARED_HOME_M &&
          Math.abs(a.heightM - b.heightM) < SHARED_RETURN_HEIGHT_M,
      )
      .map((b) => ({ a: a.name, b: b.name, heightM: Math.min(a.heightM, b.heightM) })),
  );
}

/** A drone's slot and the return height it last reported to its swarm. */
function swarmReturn(id: string): { slot: number | null; returnAltM: number | null } {
  const deviceId = deviceIdFromNodeId(id) ?? id;
  const { bySlot, registeredBySlot } = useSwarmBeaconStore.getState();
  const row = Object.values(bySlot).find((r) => r.deviceId === deviceId);
  const issued = Object.values(registeredBySlot).find((s) => s.deviceId === deviceId);
  return { slot: row?.slot ?? issued?.slot ?? null, returnAltM: row?.returnAltM ?? issued?.returnAltM ?? null };
}

/** How each of `targets` (drone-manager ids) would come home now: at the
 * height its swarm heard from it, else at its return-altitude parameter. */
export function readRecallReturns(targets: readonly { id: string; name: string }[]): Promise<RecallReturn[]> {
  const managed = useDroneManager.getState().drones;
  return Promise.all(
    targets.map(async ({ id, name }): Promise<RecallReturn> => {
      const { slot, returnAltM: reported } = swarmReturn(id);
      const protocol = managed.get(id)?.protocol ?? null;
      const rings = useTelemetryStore.getState().byDrone.get(id)?.rings;
      const home = rings?.homePosition.latest();
      const returnAltM = reported ?? (await readReturnAltitude(protocol));
      // A multirotor never descends to its return altitude; a plane does.
      const hovers = profileFromVehicleInfo(protocol?.getVehicleInfo() ?? null)?.vehicleClass === "copter";
      return {
        name,
        slot,
        home: home ? { lat: home.lat, lon: home.lon } : null,
        heightM:
          returnAltM !== null && hovers
            ? rtlCruiseAltitude(rings?.position.latest()?.relativeAlt ?? 0, returnAltM)
            : returnAltM,
      };
    }),
  );
}
