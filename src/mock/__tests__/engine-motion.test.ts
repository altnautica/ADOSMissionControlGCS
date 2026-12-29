/**
 * @license GPL-3.0-only
 *
 * What a flying demo vehicle reports agrees with itself: it never moves
 * further than its speed allows, its turn rates are the change of its angles,
 * its mode switch selects the mode it is in, and its used charge fits its
 * percentage and capacity.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { haversineDistance } from "@/lib/geo/distance";
import { px4ModeSlot } from "@/lib/protocol/firmware/px4-mode-channel";
import type { AttitudeData, PositionData } from "@/lib/types";
import { useDroneManager } from "@/stores/drone-manager";
import { resolveNodeId, useNodeRegistryStore } from "@/stores/node-registry";
import { DEMO_DRONES, type DemoDroneConfig } from "../drones";
import { mockEngine } from "../engine";
import { MAX_TURN_DPS, cruisePitch, headingChange, stepAttitude } from "../engine-attitude";
import { FLIGHT_PATHS } from "../flight-paths";
import { MockProtocol } from "../mock-protocol";

const TICK_S = 1;
const RAD_TO_DEG = 180 / Math.PI;
const FLYING = DEMO_DRONES.filter((d) => d.status === "in_mission");

const protocolOf = (d: DemoDroneConfig) =>
  useDroneManager.getState().drones.get(resolveNodeId(d.id))?.protocol as MockProtocol;
const fcOf = (d: DemoDroneConfig) => useNodeRegistryStore.getState().getEntry(resolveNodeId(d.id))!.fc;

beforeEach(() => {
  vi.useFakeTimers();
  mockEngine.start(TICK_S * 1000);
});

afterEach(() => {
  mockEngine.stop();
  useDroneManager.getState().clear();
  useNodeRegistryStore.getState().clear();
  vi.useRealTimers();
});

describe("demo flight", () => {
  it("never moves a vehicle further in a tick than its speed, waypoints included", () => {
    const last = new Map<string, PositionData>();
    const legs = new Map(FLYING.map((d) => [d.id, new Set<number>()]));
    for (let tick = 0; tick < 150; tick++) {
      mockEngine.tick();
      for (const d of FLYING) {
        const now = fcOf(d).position!;
        const before = last.get(d.id);
        last.set(d.id, now);
        legs.get(d.id)!.add(protocolOf(d).flight.missionProgress!.seq);
        if (!before) continue;
        const moved = haversineDistance(before.lat, before.lon, now.lat, now.lon);
        expect(moved, `${d.name} at tick ${tick}`).toBeLessThanOrEqual(now.groundSpeed * TICK_S * 1.001);
      }
    }
    // Every one of them passed a waypoint on the way.
    for (const [id, seqs] of legs) expect(seqs.size, id).toBeGreaterThan(1);
  });

  it("sends the change of its angles as its turn rates, and turns no faster than a vehicle can", () => {
    const [alpha] = FLYING;
    useDroneManager.getState().selectDrone(resolveNodeId(alpha.id));
    const seen: AttitudeData[] = [];
    protocolOf(alpha).onAttitude((a) => seen.push(a));
    for (let tick = 0; tick < 150; tick++) mockEngine.tick();

    // The most the noise of a still gyro adds, in degrees per second.
    const noise = 0.6;
    let fastest = 0;
    for (let i = 1; i < seen.length; i++) {
      const turned = headingChange(seen[i - 1].yaw, seen[i].yaw) / TICK_S;
      expect(Math.abs(seen[i].yawSpeed! * RAD_TO_DEG - turned)).toBeLessThan(noise);
      expect(Math.abs(seen[i].rollSpeed! * RAD_TO_DEG - (seen[i].roll - seen[i - 1].roll) / TICK_S)).toBeLessThan(noise);
      expect(Math.abs(seen[i].pitchSpeed! * RAD_TO_DEG - (seen[i].pitch - seen[i - 1].pitch) / TICK_S)).toBeLessThan(noise);
      fastest = Math.max(fastest, Math.abs(turned));
    }
    expect(fastest).toBeGreaterThan(5);
    expect(fastest).toBeLessThanOrEqual(MAX_TURN_DPS + 1e-6);
  });

  it("puts the mode switch on the slot that holds the mode, on the vehicle's own channel", () => {
    /** The slot a pulse selects on ArduPilot. */
    const slotOf = (us: number) => [1231, 1361, 1491, 1621, 1750, 2200].findIndex((edge) => us < edge) + 1;
    const EXPECTED: Record<string, { channel: number; slot: number }> = {
      "alpha-1": { channel: 5, slot: 4 }, "golf-7": { channel: 5, slot: 4 }, "echo-5": { channel: 5, slot: 1 },
      "india-9": { channel: 8, slot: 4 }, "juliet-10": { channel: 8, slot: 4 }, "mike-13": { channel: 5, slot: 1 },
      "charlie-3": { channel: 5, slot: 4 }, "delta-4": { channel: 5, slot: 4 },
    };
    for (const [id, { channel, slot }] of Object.entries(EXPECTED)) {
      const d = DEMO_DRONES.find((x) => x.id === id)!;
      useDroneManager.getState().selectDrone(resolveNodeId(id));
      let channels: number[] = [];
      protocolOf(d).onRc((rc) => { channels = rc.channels; });
      mockEngine.tick();
      const us = channels[channel - 1];
      const px4 = d.firmware === "px4" || d.firmware === "px4-vtol";
      const cal = { min: 1100, trim: 1500, max: 1900, deadzone: 10, reversed: false };
      expect(px4 ? px4ModeSlot(us, cal) + 1 : slotOf(us), id).toBe(slot);
    }
  });

  it("leaves the switch where it was in a mode no slot holds, and moves it to one that has a slot", async () => {
    const [alpha] = FLYING;
    useDroneManager.getState().selectDrone(resolveNodeId(alpha.id));
    const seen: number[] = [];
    protocolOf(alpha).onRc((rc) => seen.push(rc.channels[4]));
    mockEngine.tick();
    await protocolOf(alpha).setFlightMode("GUIDED");
    mockEngine.tick();
    await protocolOf(alpha).setFlightMode("LOITER");
    mockEngine.tick();
    expect(seen).toEqual([1555, 1555, 1425]);
  });

  it("uses the charge its percentage and its own capacity say", () => {
    mockEngine.tick();
    for (const d of DEMO_DRONES.filter((x) => x.firmware !== "inav-plane")) {
      const param = (name: string) => protocolOf(d).peekParameter(name);
      const capacity = param("BATT_CAPACITY") ?? param("BAT1_CAPACITY") ?? param("BF_BATT_CAPACITY");
      const { consumed, remaining } = fcOf(d).battery!;
      // The percentage is whole, the charge is not.
      const offBy = Math.abs(consumed! - (capacity! * (100 - remaining)) / 100);
      expect(offBy, d.id).toBeLessThanOrEqual(capacity! * 0.005);
    }
  });

  it("keeps the return height and the fence of a PX4 vehicle outside the route it flies", () => {
    for (const d of FLYING.filter((x) => x.firmware?.startsWith("px4"))) {
      const path = FLIGHT_PATHS[d.pathIndex];
      const far = Math.max(...path.map((p) => haversineDistance(path[0].lat, path[0].lon, p.lat, p.lon)));
      expect(protocolOf(d).peekParameter("GF_MAX_HOR_DIST"), d.id).toBeGreaterThan(far);
      expect(protocolOf(d).peekParameter("RTL_RETURN_ALT"), d.id).toBeGreaterThan(Math.max(...path.map((p) => p.alt)));
    }
  });
});

describe("demo attitude", () => {
  it("turns the short way across north", () => {
    expect(headingChange(350, 10)).toBeCloseTo(20);
    expect(headingChange(10, 350)).toBeCloseTo(-20);
    const start = stepAttitude(null, { course: 350, bank: 25, pitch: 0 }, 0.2);
    const next = stepAttitude(start, { course: 10, bank: 25, pitch: 0 }, 0.2);
    expect(next.heading).toBeCloseTo(356);
    expect(next.yawRate * RAD_TO_DEG).toBeCloseTo(30);
  });

  it("lifts a climbing plane's nose", () => {
    expect(cruisePitch("ardupilot-plane", 1)).toBeGreaterThan(cruisePitch("ardupilot-plane", 0));
    expect(cruisePitch("ardupilot-plane", 1)).toBeGreaterThan(0);
    expect(cruisePitch("ardupilot-plane", -1)).toBeLessThan(0);
  });
});
