/**
 * The setup overview calls a part ready only on what the vehicle reported:
 * silence is "unknown", and a pre-arm failure it has since cleared is not held
 * against it.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { flaggedPages, setupReadiness, type ReadinessInput } from "@/components/fc/workbench/readiness";
import { decodeSensorHealth } from "@/lib/sensor-health";
import type { VehicleInfo } from "@/lib/protocol/types";

const COPTER = {
  firmwareType: "ardupilot-copter", vehicleClass: "copter", firmwareVersionString: "", systemId: 1, componentId: 1, autopilotType: 3, vehicleType: 2,
} as VehicleInfo;

const SILENT: ReadinessInput = {
  info: COPTER, params: null, sensors: null, gps: undefined, rc: undefined, battery: undefined, liveOutputs: null, flightMode: null, arming: null, prearm: [],
};

const GYRO = 1 << 0;
const RECEIVER = 1 << 16;
const PREARM = 1 << 28;
const sensors = (present: number, healthy: number) =>
  decodeSensorHealth({ sensorsPresent: present, sensorsEnabled: present, sensorsHealthy: healthy });

const states = (input: Partial<ReadinessInput>) =>
  Object.fromEntries(setupReadiness({ ...SILENT, ...input }).map((c) => [c.id, c.state]));
const card = (id: string, input: Partial<ReadinessInput>) =>
  setupReadiness({ ...SILENT, ...input }).find((c) => c.id === id)!;

describe("setupReadiness", () => {
  it("claims nothing for a vehicle that has said nothing", () => {
    expect(new Set(Object.values(states({})))).toEqual(new Set(["unknown"]));
  });

  it("flags what the parameters say is not set up", () => {
    const params = new Map([["FRAME_CLASS", 0], ["FLTMODE_CH", 0], ["BATT_MONITOR", 0], ["FS_THR_ENABLE", 0], ["SERVO1_FUNCTION", 0]]);
    expect(states({ params })).toMatchObject({
      airframe: "attention", modes: "attention", power: "attention", safety: "attention", outputs: "attention",
    });
  });

  it("flags a lost radio link that ends in no action, by each vehicle's own setting", () => {
    const issue = (entries: Record<string, number>) => card("safety", { params: new Map(Object.entries(entries)), sensors: sensors(PREARM, PREARM) }).issue;
    expect(issue({ THR_FAILSAFE: 1, FS_SHORT_ACTN: 0 })).toBeUndefined();
    expect(issue({ THR_FAILSAFE: 0, FS_SHORT_ACTN: 0 })).toBe("radioFailsafeOff");
    expect(issue({ THR_FAILSAFE: 2, FS_SHORT_ACTN: 0 })).toBe("radioFailsafeOff");
    expect(issue({ FS_THR_ENABLE: 1, FS_ACTION: 2 })).toBeUndefined();
    expect(issue({ FS_THR_ENABLE: 1, FS_ACTION: 0 })).toBe("radioFailsafeOff");
  });

  it("believes the current pre-arm verdict over failures named earlier", () => {
    const prearm = ["PreArm: Compass not calibrated"];
    expect(card("safety", { prearm })).toMatchObject({ state: "attention", detail: "Compass not calibrated", issue: "notReadyToArm" });
    expect(card("safety", { prearm, sensors: sensors(PREARM, PREARM) }).state).toBe("ready");
    expect(card("safety", { sensors: sensors(PREARM, 0) }).state).toBe("attention");
  });

  it("names the faulty sensor, and does not count the pre-arm or receiver bits as sensors", () => {
    expect(card("sensors", { sensors: sensors(GYRO | RECEIVER, GYRO) }).state).toBe("ready");
    expect(card("sensors", { sensors: sensors(GYRO, 0) })).toMatchObject({ state: "attention", detail: "Gyroscope" });
    expect(card("radio", { sensors: sensors(GYRO | RECEIVER, GYRO) }).state).toBe("attention");
    expect(card("sensors", { sensors: sensors(PREARM, PREARM) }).state).toBe("unknown");
    expect(card("sensors", { sensors: sensors(GYRO | RECEIVER | PREARM, GYRO) }).facts[0].value).toBe("1 / 1");
  });

  it("sends the operator to a page for a silent receiver and a failed pre-arm check", () => {
    const cards = setupReadiness({ ...SILENT, sensors: sensors(GYRO | RECEIVER | PREARM, GYRO) });
    expect(flaggedPages(cards, [{ id: "health" }, { id: "receiver" }])).toEqual(new Set(["health", "receiver"]));
  });

  it("asks a Betaflight or iNav board for nothing it cannot report", () => {
    const labels = (id: string) => card(id, { info: { ...COPTER, firmwareType: "betaflight" }, flightMode: "ACRO", liveOutputs: 4, params: new Map([["BF_FS_PROCEDURE", 0]]) });
    expect(labels("modes")).toMatchObject({ state: "ready", facts: [{ label: "currentMode", value: "ACRO" }] });
    expect(labels("outputs").facts).toEqual([{ label: "liveOutputs", value: 4 }]);
    expect(labels("outputs").state).toBe("ready");
    expect(card("outputs", { info: { ...COPTER, firmwareType: "inav" }, liveOutputs: 0, params: new Map() }).state).toBe("unknown");
    expect(labels("safety").facts.map((f) => f.label)).not.toContain("lowBattery");
    expect(labels("safety").facts).toContainEqual(expect.objectContaining({ label: "radioLoss", value: 0, option: "BF_FS_PROCEDURE" }));
  });

  it("names the airframe a PX4 vehicle flies, and shows the number of one it does not know", () => {
    const frame = (id: number) => card("airframe", { info: { ...COPTER, firmwareType: "px4" }, params: new Map([["SYS_AUTOSTART", id]]) }).facts.find((f) => f.label === "frame")?.value;
    expect(frame(4001)).toBe("Generic Quadrotor X");
    expect(frame(99999)).toBe(99999);
  });

  it("names the flight controller board, and shows the number of one it does not know", () => {
    const board = (boardId?: number) => card("firmware", { info: { ...COPTER, boardId } }).facts.find((f) => f.label === "board")?.value;
    expect(board(50)).toMatch(/[a-z]/i);
    expect(board(64999)).toBe(64999);
    expect(board(0)).toBeNull();
  });

  it("marks the page that deals with each problem, among those the vehicle has", () => {
    const cards = setupReadiness({ ...SILENT, params: new Map([["BATT_MONITOR", 0]]), sensors: sensors(GYRO, 0) });
    expect(flaggedPages(cards, [{ id: "power" }, { id: "calibrate" }])).toEqual(new Set(["power", "calibrate"]));
  });
});
