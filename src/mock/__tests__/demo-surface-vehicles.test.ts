/**
 * @license GPL-3.0-only
 *
 * The demo boat and submarine stay on open water, the rover stays on land, and
 * none of the three ever leaves the surface: they start at altitude 0, hold no
 * take-off in their mission and report no airspeed.
 */

import { afterEach, describe, expect, it } from "vitest";

import { haversineDistance } from "@/lib/geo/distance";
import { useDroneManager } from "@/stores/drone-manager";
import { resolveNodeId, useNodeRegistryStore } from "@/stores/node-registry";
import { buildDemoStatus, DEMO_AGENTS } from "../demo-seed/fleet";
import { configToFleetDrone, DEMO_DRONES, isSurfaceVehicle, type DemoDroneConfig } from "../drones";
import { mockEngine } from "../engine";
import { seedDemoNodes } from "../engine-seed";
import { FLIGHT_PATHS, interpolatePath, type PathWaypoint } from "../flight-paths";
import { MockProtocol } from "../mock-protocol";

type LatLon = readonly [number, number];

/** The lake's shoreline. */
const SHORE: readonly LatLon[] = [
  [12.91847, 77.63967], [12.91832, 77.63974], [12.91798, 77.64093], [12.917, 77.63998], [12.91659, 77.63897],
  [12.91695, 77.63872], [12.91837, 77.63884], [12.91872, 77.63891], [12.91847, 77.63948], [12.91871, 77.63926],
  [12.91887, 77.63891], [12.92025, 77.63902], [12.92144, 77.63935], [12.92336, 77.64031], [12.92308, 77.64134],
  [12.92382, 77.64462], [12.92285, 77.64515], [12.92184, 77.64412], [12.91802, 77.64102],
];
const ISLAND_CENTRE: LatLon = [12.92081, 77.6413];
const ISLAND_CLEARANCE_M = 100;

function onLake(lat: number, lon: number): boolean {
  let inside = false;
  for (let i = 0, j = SHORE.length - 1; i < SHORE.length; j = i++) {
    const [latA, lonA] = SHORE[i];
    const [latB, lonB] = SHORE[j];
    if (latA > lat !== latB > lat && lon < ((lonB - lonA) * (lat - latA)) / (latB - latA) + lonA) inside = !inside;
  }
  return inside;
}

function drone(id: string): DemoDroneConfig {
  return DEMO_DRONES.find((d) => d.id === id)!;
}

/** Every twentieth of every leg, the closing one included. */
function alongLoop(path: PathWaypoint[]): { lat: number; lon: number }[] {
  return path.flatMap((from, i) =>
    Array.from({ length: 20 }, (_, k) => interpolatePath(from, path[(i + 1) % path.length], k / 20)),
  );
}

const SURFACE = DEMO_DRONES.filter((d) => isSurfaceVehicle(d.firmware));

afterEach(() => {
  mockEngine.stop();
  useDroneManager.getState().clear();
  useNodeRegistryStore.getState().clear();
});

describe("demo surface vehicle routes", () => {
  it.each(["juliet-10", "mike-13"])("keeps %s on the water and clear of the island", (id) => {
    for (const { lat, lon } of alongLoop(FLIGHT_PATHS[drone(id).pathIndex])) {
      expect(onLake(lat, lon), `${lat}, ${lon}`).toBe(true);
      expect(haversineDistance(lat, lon, ...ISLAND_CENTRE)).toBeGreaterThan(ISLAND_CLEARANCE_M);
    }
  });

  it("keeps the rover's route off the water", () => {
    for (const { lat, lon } of FLIGHT_PATHS[drone("india-9").pathIndex]) {
      expect(onLake(lat, lon), `${lat}, ${lon}`).toBe(false);
    }
  });

  it("puts each home at the start of its route", () => {
    expect(SURFACE.map((d) => d.id)).toEqual(["india-9", "juliet-10", "mike-13"]);
    for (const d of SURFACE) {
      const [start] = FLIGHT_PATHS[d.pathIndex];
      expect([d.homeLat, d.homeLon], d.id).toEqual([start.lat, start.lon]);
    }
  });
});

describe("demo surface vehicle state", () => {
  it("starts at altitude 0 in every seed, while an aircraft on a mission starts airborne", () => {
    seedDemoNodes(Date.now());
    const seeded = (id: string) => useNodeRegistryStore.getState().getEntry(resolveNodeId(id))?.fc;
    for (const d of SURFACE) {
      expect(seeded(d.id)?.position, d.id).toMatchObject({ alt: 0, relativeAlt: 0 });
      expect(configToFleetDrone(d).position, d.id).toMatchObject({ alt: 0, relativeAlt: 0 });
      const index = DEMO_AGENTS.findIndex((a) => a.deviceId === d.id);
      expect(buildDemoStatus(DEMO_AGENTS[index], index, 0).telemetry?.position?.alt_rel, d.id).toBe(0);
    }
    expect(seeded("alpha-1")?.position?.relativeAlt).toBeGreaterThan(0);
    expect(SURFACE.map((d) => seeded(d.id)?.frameType)).toEqual(["Rover", "Boat", "Sub"]);
  });

  it("holds no take-off, moves level with no airspeed, and targets the waypoint it heads for", async () => {
    mockEngine.start(1_000_000);
    const protocols = new Map<string, MockProtocol>();
    const attitudes = new Map<string, { roll: number; pitch: number }>();
    for (const d of SURFACE) {
      const protocol = useDroneManager.getState().drones.get(resolveNodeId(d.id))?.protocol as MockProtocol;
      protocols.set(d.id, protocol);
      protocol.onAttitude((a) => attitudes.set(d.id, a));
    }
    mockEngine.tick();

    for (const d of SURFACE) {
      const items = await protocols.get(d.id)!.downloadMission();
      expect(items.length, d.id).toBeGreaterThan(0);
      expect(items.some((it) => it.command === 22), d.id).toBe(false);
      expect(attitudes.get(d.id)!.pitch, d.id).toBeCloseTo(0);
      expect(Math.abs(attitudes.get(d.id)!.roll), d.id).toBeLessThanOrEqual(5);
      expect(useNodeRegistryStore.getState().getEntry(resolveNodeId(d.id))?.fc.position, d.id)
        .toMatchObject({ relativeAlt: 0, airSpeed: 0 });
      const { seq } = protocols.get(d.id)!.flight.missionProgress!;
      expect(FLIGHT_PATHS[d.pathIndex].map((p) => Math.round(p.lat * 1e7))).toContain(items.find((it) => it.seq === seq)?.x);
    }
  });
});
