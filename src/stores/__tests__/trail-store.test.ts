/**
 * @license GPL-3.0-only
 *
 * The flown track: a position the autopilot has not estimated yet (0,0) is not
 * a place, each drone keeps its own trail, and a long flight is thinned without
 * losing its start or its distance.
 */

import { beforeEach, describe, expect, it } from "vitest";

import { haversineDistance } from "@/lib/geo/distance";
import { useDroneManager } from "../drone-manager";
import { TRAIL_MAX_POINTS, useTrailStore } from "../trail-store";

/** About 5.5 m of latitude, one position at 5 Hz above walking pace. */
const STEP_DEG = 0.00005;
const START = { lat: 12.92, lon: 77.64 };

function trail(id: string) {
  return useTrailStore.getState().trails.get(id);
}

beforeEach(() => {
  useTrailStore.getState().clearAll();
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
});

describe("trail store", () => {
  it("never records 0,0", () => {
    const { pushPoint } = useTrailStore.getState();
    pushPoint("a", 0, 0, 0);
    expect(trail("a")).toBeUndefined();
    pushPoint("a", START.lat, START.lon, 1);
    pushPoint("a", 0, 0, 0);
    pushPoint("a", START.lat + STEP_DEG, START.lon, 1);
    expect(trail("a")!.points).toHaveLength(2);
    expect(trail("a")!.distanceM).toBeLessThan(10);
  });

  it("keeps two drones' trails apart, through a selection change", () => {
    useDroneManager.setState({ selectedDroneId: "a" });
    const { pushPoint } = useTrailStore.getState();
    pushPoint("a", START.lat, START.lon);
    pushPoint("b", 47, 8);
    pushPoint("a", START.lat + STEP_DEG, START.lon);

    useDroneManager.getState().selectDrone("b");
    useDroneManager.getState().selectDrone("a");

    expect(trail("a")!.points.map((p) => p.lat)).toEqual([START.lat, START.lat + STEP_DEG]);
    expect(trail("b")!.points.map((p) => p.lat)).toEqual([47]);

    useTrailStore.getState().clear("a");
    expect(trail("a")).toBeUndefined();
    expect(trail("b")!.points).toHaveLength(1);
  });

  it("thins a long track, keeping its start, its newest points, its distance and its height", () => {
    const flown = TRAIL_MAX_POINTS * 5;
    const lat = (i: number) => START.lat + i * STEP_DEG;
    for (let i = 0; i <= flown; i++) {
      useTrailStore.getState().pushPoint("a", lat(i), START.lon, i === 10 ? 80 : 40);
    }

    const { points, distanceM, maxAltM } = trail("a")!;
    expect(points.length).toBeLessThanOrEqual(TRAIL_MAX_POINTS);
    expect(points[0].lat).toBe(START.lat);
    expect(points.slice(-100).map((p) => p.lat)).toEqual(Array.from({ length: 100 }, (_, k) => lat(flown - 99 + k)));
    expect(maxAltM).toBe(80);
    const straight = haversineDistance(START.lat, START.lon, lat(flown), START.lon);
    expect(Math.abs(distanceM - straight)).toBeLessThan(straight * 0.001);
    // The middle of the flight is still drawn: no gap longer than a tenth of it.
    const longest = Math.max(...points.slice(1).map((p, i) => p.lat - points[i].lat));
    expect(longest).toBeLessThan((flown * STEP_DEG) / 10);
  });

  it("thins a track that circles one small spot", () => {
    for (let i = 0; i < TRAIL_MAX_POINTS * 3; i++) {
      const angle = (i * Math.PI) / 4;
      useTrailStore.getState().pushPoint("a", START.lat + Math.sin(angle) * 0.00003, START.lon + Math.cos(angle) * 0.00003);
    }
    expect(trail("a")!.points.length).toBeLessThanOrEqual(TRAIL_MAX_POINTS);
    expect(trail("a")!.distanceM).toBeGreaterThan(1000);
  });
});
