"use client";

/**
 * @module use-trail
 * @description One drone's flown track for a map layer or readout. The caller
 * re-renders when that drone's trail changes, not when another drone moves.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useDroneManager } from "@/stores/drone-manager";
import { useTrailStore, type TrailPoint } from "@/stores/trail-store";

export interface TrailView {
  /** Oldest first; a new array whenever the trail changes. */
  points: readonly TrailPoint[];
  distanceM: number;
  maxAltM: number;
}

const EMPTY: TrailView = { points: [], distanceM: 0, maxAltM: 0 };

export function useTrail(droneId: string | null): TrailView {
  const trail = useTrailStore((s) => (droneId === null ? undefined : s.trails.get(droneId)));
  const version = useTrailStore((s) => (droneId === null ? 0 : (s.trails.get(droneId)?.version ?? 0)));
  return useMemo(() => {
    void version; // the trail mutates in place; its version is the trigger
    if (!trail) return EMPTY;
    return { points: trail.points.slice(), distanceM: trail.distanceM, maxAltM: trail.maxAltM };
  }, [trail, version]);
}

/** The selected drone's track. */
export function useSelectedTrail(): TrailView {
  return useTrail(useDroneManager((s) => s.selectedDroneId));
}
