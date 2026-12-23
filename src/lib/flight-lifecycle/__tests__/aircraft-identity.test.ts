/**
 * A directly connected aircraft gets a new drone id on every connection. Its
 * record is found by the flight controller's own hardware id, so what the
 * operator entered once is in every later flight.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (k: string) => idb.get(k),
  set: async (k: string, v: unknown) => void idb.set(k, v),
}));

import { aircraftIdOf } from "@/lib/aircraft-id";
import { decodeAutopilotVersion } from "@/lib/protocol/messages/vehicle-info";
import type { VehicleInfo } from "@/lib/protocol/types/core";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { operatorSnapshot } from "../operator";

const registry = () => useAircraftRegistryStore.getState();

function connect(id: string, info: Partial<VehicleInfo>) {
  const drone = { id, name: "Direct link", protocol: { getVehicleInfo: () => info } } as unknown as ManagedDrone;
  useDroneManager.setState({ drones: new Map([[id, drone]]) });
}

beforeEach(() => useAircraftRegistryStore.setState({ aircraft: {} }));
afterEach(() => useDroneManager.setState({ drones: new Map() }));

// First: the records are read once, on the first save.
it("the record is the stored one when the drone armed before the records were read", async () => {
  idb.set("altcmd:aircraft-registry", { stored: { id: "stored", name: "Mine", hardwareUids: ["beef"] } });
  connect("random-3", { hardwareUid: "beef", vehicleClass: "copter" });
  operatorSnapshot("random-3", "Direct link");
  await registry().ensureLoaded();
  expect(Object.keys(registry().aircraft)).toEqual(["stored"]);
  expect(operatorSnapshot("random-3", "Direct link").aircraftId).toBe("stored");
});

describe("the hardware id in AUTOPILOT_VERSION", () => {
  function payload(length: number, bytes: Record<number, number>): DataView {
    const p = new Uint8Array(length);
    for (const [at, value] of Object.entries(bytes)) p[Number(at)] = value;
    return new DataView(p.buffer);
  }
  const uid = (dv: DataView) => decodeAutopilotVersion(dv).hardwareUid;

  it("is uid2 byte for byte, else uid", () => {
    expect(uid(payload(78, { 8: 1, 60: 0xab, 61: 0x01, 71: 0xff }))).toBe("ab01" + "00".repeat(9) + "ff");
    expect(uid(payload(78, { 8: 0xff, 15: 0x12 }))).toBe("ff" + "00".repeat(6) + "12");
  });

  it("is absent when the firmware sends zeros or a payload without uid2", () => {
    expect(uid(payload(78, {}))).toBeUndefined();
    expect(uid(payload(60, {}))).toBeUndefined();
    expect(uid(payload(60, { 9: 0x22 }))).toBe("0022");
  });
});

describe("the record of the aircraft that armed", () => {
  it("is the same one over two direct connections, and counts both flights", () => {
    connect("random-1", { hardwareUid: "beef", vehicleClass: "plane" });
    expect(operatorSnapshot("random-1", "Direct link").aircraftId).toBeUndefined();
    registry().update("random-1", { registrationNumber: "UA-1" });
    registry().recordFlight("random-1", 3600);

    connect("random-2", { hardwareUid: "beef", vehicleClass: "plane" });
    const second = operatorSnapshot("random-2", "Direct link");
    expect(second).toMatchObject({ aircraftId: "random-1", aircraftRegistration: "UA-1" });
    registry().recordFlight(aircraftIdOf({ droneId: "random-2", aircraftId: second.aircraftId }), 3600);

    expect(Object.values(registry().aircraft)).toHaveLength(1);
    expect(registry().aircraft["random-1"]).toMatchObject({ vehicleType: "plane", totalFlights: 2, totalFlightHours: 2 });
  });

  it("found by drone id learns the hardware id", () => {
    registry().upsert({ id: "node:x", name: "Paired" });
    connect("node:x", { hardwareUid: "cafe", vehicleClass: "copter" });
    operatorSnapshot("node:x", "Paired");
    expect(registry().aircraft["node:x"].hardwareUids).toEqual(["cafe"]);
  });

  it("has no type when the vehicle's class is unknown", () => {
    connect("u", { vehicleClass: "unknown" });
    operatorSnapshot("u", "Unknown");
    expect(registry().aircraft.u.vehicleType).toBeUndefined();
  });
});
