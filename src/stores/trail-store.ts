/**
 * @module trail-store
 * @description The flown track of every drone: position points for the map
 * layers, plus the distance and greatest height of the whole track.
 *
 * Points closer than about a metre to the last one are skipped. A full trail
 * is thinned, not cut: its older points are spread further apart, so the track
 * always starts where the drone was first seen. Distance and height accumulate
 * on arrival, so thinning never shortens them.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { haversineDistance } from "@/lib/geo/distance";
import { createVersionBumper } from "./coalesced-version";

export interface TrailPoint {
  lat: number;
  lon: number;
  /** Metres above home; absent when the link reported no height above home. */
  alt?: number;
}

export interface DroneTrail {
  /** Oldest first. Mutated in place; `version` says when it changed. */
  points: TrailPoint[];
  /** Metres flown over every accepted point, thinned ones included. */
  distanceM: number;
  /** Greatest reported height above home, in metres; 0 when none was reported. */
  maxAltM: number;
  version: number;
}

/** The key a flight replay draws its track under. */
export const REPLAY_TRAIL_ID = "replay";

/** Points one trail holds before its older part is thinned. */
export const TRAIL_MAX_POINTS = 1000;
/** The newest points, kept at full detail when a trail is thinned. */
const RECENT_POINTS = 250;
/** Points the older part may keep after a thinning. */
const OLDER_POINTS = 375;
/** The first spacing tried between older points, in metres. */
const FIRST_SPACING_M = 2;

interface TrailStoreState {
  /** Trails by drone id. Mutated in place. */
  trails: Map<string, DroneTrail>;
  _version: number;
  pushPoint: (droneId: string, lat: number, lon: number, alt?: number) => void;
  /** Drop one drone's trail. */
  clear: (droneId: string) => void;
  clearAll: () => void;
}

/** The first and last of `points`, and between them those at least `spacingM` apart. */
function spaced(points: readonly TrailPoint[], spacingM: number): TrailPoint[] {
  let last = points[0];
  const kept = [last];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (haversineDistance(last.lat, last.lon, p.lat, p.lon) < spacingM) continue;
    kept.push(p);
    last = p;
  }
  kept.push(points[points.length - 1]);
  return kept;
}

function thin(points: readonly TrailPoint[]): TrailPoint[] {
  const split = points.length - RECENT_POINTS;
  let older = points.slice(0, split);
  for (let spacing = FIRST_SPACING_M; older.length > OLDER_POINTS; spacing *= 2) {
    older = spaced(older, spacing);
  }
  return older.concat(points.slice(split));
}

/** One notification per frame, however many drones report positions. */
const bumper = createVersionBumper(() =>
  useTrailStore.setState((s) => ({ _version: s._version + 1 })),
);

/** Test/debug affordance: true while a coalesced bump is pending. */
export const trailBumpPending = bumper.hasPendingBump;

export const useTrailStore = create<TrailStoreState>((set, get) => ({
  trails: new Map(),
  _version: 0,

  pushPoint: (droneId, lat, lon, alt) => {
    // 0,0 is the autopilot's "no position estimate yet", not a place.
    if (lat === 0 && lon === 0) return;
    const { trails } = get();
    let trail = trails.get(droneId);
    if (!trail) {
      trail = { points: [], distanceM: 0, maxAltM: 0, version: 0 };
      trails.set(droneId, trail);
    }
    if (alt !== undefined && alt > trail.maxAltM) {
      trail.maxAltM = alt;
      trail.version += 1;
      bumper.scheduleVersionBump();
    }
    const last = trail.points.at(-1);
    if (last) {
      // Skip a point that has not moved (< ~1 m).
      if (Math.abs(lat - last.lat) < 0.00001 && Math.abs(lon - last.lon) < 0.00001) return;
      trail.distanceM += haversineDistance(last.lat, last.lon, lat, lon);
    }
    if (trail.points.length >= TRAIL_MAX_POINTS) trail.points = thin(trail.points);
    trail.points.push({ lat, lon, alt });
    trail.version += 1;
    bumper.scheduleVersionBump();
  },

  clear: (droneId) => {
    if (get().trails.delete(droneId)) set((s) => ({ _version: s._version + 1 }));
  },

  clearAll: () => {
    bumper.cancelVersionBump();
    set({ trails: new Map(), _version: 0 });
  },
}));
