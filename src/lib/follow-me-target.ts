/**
 * Where a follow-me session may send the drone: a point beside the operator,
 * never the operator's own position, with enough height above the ground there
 * and under the drone.
 *
 * @module follow-me-target
 * @license GPL-3.0-only
 */

import { bearing, offsetPoint } from "@/lib/drawing/geo-utils";
import { getElevations } from "@/lib/terrain/terrain-provider";
import type { GcsPosition } from "@/stores/gcs-location-store";

/**
 * Reported horizontal accuracy above which a browser fix is not a position
 * this may fly an aircraft near. A Wi-Fi or IP-fallback fix routinely reports
 * hundreds to thousands of metres while being fresh.
 */
const MAX_ACCURACY_M = 10;

/** The closest the target comes to the reported location, metres. */
const MIN_STANDOFF_M = 10;
/** Distance kept beyond the location error, metres. */
const ACCURACY_MARGIN_M = 5;

/** The least height above the ground a session flies at, metres. */
const MIN_TERRAIN_CLEARANCE_M = 8;
/** How long a ground elevation may take before it counts as unknown. */
const TERRAIN_TIMEOUT_MS = 4000;

export interface LatLon {
  lat: number;
  lon: number;
}

/** Whether a fix is precise enough to fly an aircraft near. */
export function accurate(fix: GcsPosition): boolean {
  return Number.isFinite(fix.accuracy) && fix.accuracy <= MAX_ACCURACY_M;
}

/**
 * The point the drone holds for `fix`: on the line from the operator to the
 * drone, so the drone never crosses over the operator to reach it.
 */
export function standoffTarget(fix: GcsPosition, drone: LatLon): LatLon {
  const distance = Math.max(MIN_STANDOFF_M, fix.accuracy + ACCURACY_MARGIN_M);
  const [lat, lon] = offsetPoint(fix.lat, fix.lon, bearing(fix.lat, fix.lon, drone.lat, drone.lon), distance);
  return { lat, lon };
}

/** The drone's position with its height above mean sea level and above home. */
export interface DroneFix extends LatLon {
  alt: number;
  relativeAlt: number;
}

export type TerrainProblem = "terrainLow" | "terrainUnknown";

/**
 * Whether the ground leaves too little height, or is not known, under the
 * drone now or at `target` flown `altitudeM` above home. Heights above home
 * say nothing about the ground elsewhere, which may rise.
 */
export async function terrainProblem(
  drone: DroneFix,
  target: LatLon | null,
  altitudeM: number,
): Promise<TerrainProblem | null> {
  const flown = [{ lat: drone.lat, lon: drone.lon, amsl: drone.alt }];
  if (target) flown.push({ ...target, amsl: drone.alt - drone.relativeAlt + altitudeM });

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TERRAIN_TIMEOUT_MS);
  let ground: Array<number | null>;
  try {
    ground = await getElevations(flown, abort.signal);
  } catch {
    return "terrainUnknown";
  } finally {
    clearTimeout(timer);
  }

  const clearances = flown.map((p, i) => p.amsl - (ground[i] ?? Number.NaN));
  if (clearances.some((c) => c < MIN_TERRAIN_CLEARANCE_M)) return "terrainLow";
  return clearances.every(Number.isFinite) ? null : "terrainUnknown";
}
