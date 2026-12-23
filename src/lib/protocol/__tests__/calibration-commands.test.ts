/**
 * @license GPL-3.0-only
 *
 * PREFLIGHT_CALIBRATION slots differ between ArduPilot and PX4: a slot the
 * vehicle does not read is refused, or worse, accepted without effect.
 */

import { describe, expect, it } from "vitest";
import { cmdStartCalibration } from "../mavlink-adapter/commands/calibration";
import type { CommandContext } from "../mavlink-adapter/commands/context";
import { createFirmwareHandlerByType } from "../firmware/ardupilot";
import type { FirmwareType } from "../types";

function start(firmwareType: FirmwareType, type: Parameters<typeof cmdStartCalibration>[1]) {
  const sent: [number, number[]][] = [];
  const ctx = {
    firmwareHandler: createFirmwareHandlerByType(firmwareType),
    sendCommandLong: async (command: number, params: number[]) => {
      sent.push([command, params]);
      return { success: true, resultCode: 0, message: "" };
    },
  } as unknown as CommandContext;
  return cmdStartCalibration(ctx, type).then((result) => ({ sent, result }));
}

const PREFLIGHT_CALIBRATION = 241;

describe("airspeed calibration", () => {
  it("is ArduPilot's ground pressure slot and PX4's own", async () => {
    expect((await start("ardupilot-plane", "airspeed")).sent).toEqual([[PREFLIGHT_CALIBRATION, [0, 0, 1, 0, 0, 0, 0]]]);
    expect((await start("px4", "airspeed")).sent).toEqual([[PREFLIGHT_CALIBRATION, [0, 0, 0, 0, 0, 2, 0]]]);
  });
});

describe("speed controller calibration", () => {
  it("goes out to PX4 only: ArduPilot has no command for it", async () => {
    expect((await start("px4", "esc")).sent).toEqual([[PREFLIGHT_CALIBRATION, [0, 0, 0, 0, 0, 0, 1]]]);
    const { sent, result } = await start("ardupilot-copter", "esc");
    expect(sent).toEqual([]);
    expect(result.success).toBe(false);
  });
});
