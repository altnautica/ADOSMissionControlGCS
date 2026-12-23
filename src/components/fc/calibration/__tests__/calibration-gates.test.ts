/**
 * @license GPL-3.0-only
 *
 * A calibration is offered only where the vehicle does it. ArduPilot accepts
 * an airspeed calibration with no airspeed sensor and refuses several others.
 */

import { describe, expect, it } from "vitest";
import type { FirmwareType, VehicleClass } from "@/lib/protocol/types";
import type { MockFirmware } from "@/mock/mock-firmware";
import { MockProtocol } from "@/mock/mock-protocol";
import { calibrationGates } from "../calibration-gates";

const gates = (firmwareType: FirmwareType, vehicleClass: VehicleClass, params: Record<string, number> | null, vehicleType = 2) =>
  calibrationGates({ firmwareType, vehicleClass, vehicleType }, params && new Map(Object.entries(params)));

describe("airspeed", () => {
  const plane = (params: Record<string, number> | null) => gates("ardupilot-plane", "plane", params, 1).airspeed;

  it("needs a sensor that is switched on", () => {
    expect(plane({ ARSPD_ENABLE: 1, ARSPD_TYPE: 1 })).toBe(true);
    expect(plane({ ARSPD_ENABLE: 1, ARSPD_TYPE: 0, ARSPD2_TYPE: 2 })).toBe(true);
    expect(plane({ ARSPD_ENABLE: 0, ARSPD_TYPE: 1 })).toBe(false);
    expect(plane({ ARSPD_ENABLE: 1, ARSPD_TYPE: 0 })).toBe(false);
    expect(plane(null)).toBe(false);
  });

  it("is a wing's, on either firmware", () => {
    expect(gates("ardupilot-copter", "copter", { ARSPD_ENABLE: 1, ARSPD_TYPE: 1 }).airspeed).toBe(false);
    expect(gates("px4", "vtol", {}).airspeed).toBe(true);
    expect(gates("px4", "copter", {}).airspeed).toBe(false);
  });
});

describe("speed controllers", () => {
  const copter = (params: Record<string, number>, vehicleType = 2) => gates("ardupilot-copter", "copter", { ESC_CALIBRATION: 0, ...params }, vehicleType).esc;

  it("are calibrated at a start on an analog signal only", () => {
    expect(copter({ MOT_PWM_TYPE: 0 })).toBe("boot");
    // Brushed outputs skip it and keep the setting; DShot has no end points.
    expect(copter({ MOT_PWM_TYPE: 3 })).toBeNull();
    expect(copter({ MOT_PWM_TYPE: 6 })).toBeNull();
    expect(copter({ MOT_PWM_TYPE: 0 }, 4)).toBeNull();
  });

  it("are left alone where the vehicle has no such setting", () => {
    expect(gates("ardupilot-rover", "rover", { MOT_PWM_TYPE: 0 }).esc).toBeNull();
    expect(gates("ardupilot-plane", "plane", {}).esc).toBeNull();
  });
});

describe("what is offered on a demo vehicle", () => {
  const vehicles: MockFirmware[] = ["ardupilot-copter", "ardupilot-heli", "ardupilot-plane", "ardupilot-rover", "ardupilot-sub", "px4", "px4-vtol"];
  it.each(vehicles)("is accepted by %s", async (firmware) => {
    const protocol = new MockProtocol(firmware);
    const info = protocol.getVehicleInfo();
    const held = new Map((await protocol.getAllParameters()).map((p) => [p.name, p.value]));
    const offered = calibrationGates(info, held);
    for (const type of ["airspeed", "compassmot"] as const) {
      if (offered[type]) expect((await protocol.startCalibration(type)).success, type).toBe(true);
    }
    expect((await protocol.startCalibration("esc")).success).toBe(offered.esc === "command");
    if (offered.esc === "boot") expect(held.has("ESC_CALIBRATION")).toBe(true);
    await protocol.disconnect();
  });
});
