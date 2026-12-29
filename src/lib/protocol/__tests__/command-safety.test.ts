/**
 * @module protocol/command-safety.test
 * @description Pins the gates on the four command paths that could act on a
 * vehicle they were not meant for, or act at all without being asked:
 *
 * - ArduPilot's vendor calibration range (424xx) was sent unconditionally.
 *   PX4 and the MSP firmwares answer UNSUPPORTED at best; the refusal now
 *   names the connected firmware instead of the operator watching a silent
 *   no-op. FIXED_MAG_CAL_YAW (42006) is common.xml and both autopilots
 *   implement it, so it is not gated; it needs the vehicle's real yaw.
 * - CompassMot rode PREFLIGHT_CALIBRATION param6, an ArduPilot-only slot, and
 *   had a second entry point that bypassed even the type switch.
 * - `killSwitch` cuts the motors in flight. The protocol layer refuses unless
 *   the caller states the operator confirmed it, and sends the forced disarm:
 *   ArduPlane refuses DO_FLIGHTTERMINATION unless its advanced failsafe is set
 *   up, so the emergency stop did nothing on a plane.
 * - `guidedGoto` was a raw transport write that reported success for reaching
 *   the socket, squeezed lat/lon through COMMAND_LONG float32 params, and
 *   sent yaw 0 (north) where the spec asks for NaN ("keep current yaw").
 * - PX4 flies the altitude of a reposition or an orbit as AMSL whatever the
 *   frame says, so a height above home has to be converted with the home
 *   altitude, and refused while that is unknown.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect } from "vitest";
import {
  cmdStartCalibration,
  cmdAcceptCompassCal,
  cmdCancelCompassCal,
  cmdStartGnssMagCal,
  cmdConfirmAccelCalPos,
  cmdCancelCalibration,
  cmdKillSwitch,
  cmdGuidedGoto,
  cmdOrbit,
  type CommandContext,
} from "../mavlink-adapter/commands";
import { CommandQueue } from "../command-queue";
import type { CommandResult, FirmwareType } from "../types";

const MAV_CMD = {
  PREFLIGHT_CALIBRATION: 241,
  COMPONENT_ARM_DISARM: 400,
  DO_REPOSITION: 192,
  DO_ORBIT: 34,
  ARDUPILOT_ACCEPT_MAG_CAL: 42425,
  ARDUPILOT_CANCEL_MAG_CAL: 42426,
  ARDUPILOT_START_MAG_CAL: 42424,
  FIXED_MAG_CAL_YAW: 42006,
  ARDUPILOT_ACCEL_CAL_POS: 42429,
} as const;

/** MAV_FRAME_GLOBAL: altitude AMSL. */
const MAV_FRAME_GLOBAL = 0;
/** MAV_FRAME_GLOBAL_RELATIVE_ALT_INT. */
const MAV_FRAME_GLOBAL_RELATIVE_ALT_INT = 6;

type SentLong = { command: number; params: number[] };
type SentInt = {
  command: number;
  params: number[];
  x: number;
  y: number;
  z: number;
  frame: number;
};

function ctxWith(firmwareType: FirmwareType | undefined, homeAltitudeAmsl: number | null = null) {
  const longs: SentLong[] = [];
  const ints: SentInt[] = [];
  const rawWrites: Uint8Array[] = [];
  const ctx: CommandContext = {
    transport: {
      isConnected: true,
      send: (data: Uint8Array) => rawWrites.push(data),
    } as unknown as CommandContext["transport"], // the two members these senders touch
    firmwareHandler: firmwareType
      ? ({ firmwareType } as unknown as CommandContext["firmwareHandler"])
      : null,
    commandQueue: new CommandQueue(),
    targetSysId: 1,
    targetCompId: 1,
    sysId: 255,
    compId: 190,
    homeAltitudeAmsl,
    sendCommandLong: (command, params): Promise<CommandResult> => {
      longs.push({ command, params: [...params] });
      return Promise.resolve({ success: true, resultCode: 0, message: "ok" });
    },
    sendCommandInt: (command, params, x, y, z, frame): Promise<CommandResult> => {
      ints.push({ command, params: [...params], x, y, z, frame });
      return Promise.resolve({ success: true, resultCode: 0, message: "ok" });
    },
  };
  return { ctx, longs, ints, rawWrites };
}

describe("ArduPilot vendor calibration gating", () => {
  const vendorCalls: Array<[string, (ctx: CommandContext) => Promise<CommandResult>]> = [
    ["accept compass cal", (ctx) => cmdAcceptCompassCal(ctx)],
    ["cancel compass cal", (ctx) => cmdCancelCompassCal(ctx)],
    ["compassmot", (ctx) => cmdStartCalibration(ctx, "compassmot")],
  ];

  it.each(vendorCalls)("%s reaches the wire on ArduPilot", async (_label, call) => {
    const { ctx, longs } = ctxWith("ardupilot-copter");
    const result = await call(ctx);
    expect(result.success).toBe(true);
    expect(longs).toHaveLength(1);
  });

  it.each(vendorCalls)("%s is refused on PX4, sending nothing", async (_label, call) => {
    const { ctx, longs } = ctxWith("px4");
    const result = await call(ctx);
    expect(result.success).toBe(false);
    // MAV_RESULT_UNSUPPORTED, and the message names the firmware so the
    // operator is not left watching a command that quietly did nothing.
    expect(result.resultCode).toBe(3);
    expect(result.message).toContain("px4");
    expect(longs).toHaveLength(0);
  });

  it.each(vendorCalls)("%s is refused on Betaflight", async (_label, call) => {
    const { ctx, longs } = ctxWith("betaflight");
    const result = await call(ctx);
    expect(result.success).toBe(false);
    expect(longs).toHaveLength(0);
  });

  it("the accel-cal position no-ack sender writes no frame off ArduPilot", () => {
    const armed = ctxWith("px4");
    cmdConfirmAccelCalPos(armed.ctx, 1);
    expect(armed.rawWrites).toHaveLength(0);

    const ap = ctxWith("ardupilot-copter");
    cmdConfirmAccelCalPos(ap.ctx, 1);
    expect(ap.rawWrites).toHaveLength(1);
  });

  it("every ardupilot vehicle class passes the gate, not just copter", async () => {
    for (const fw of ["ardupilot-copter", "ardupilot-plane", "ardupilot-rover", "ardupilot-sub"] as const) {
      const { ctx, longs } = ctxWith(fw);
      const result = await cmdAcceptCompassCal(ctx);
      expect(result.success, fw).toBe(true);
      expect(longs, fw).toHaveLength(1);
    }
  });

  it("the standard cancel is not gated: all-zero PREFLIGHT_CALIBRATION is universal", async () => {
    const { ctx, longs } = ctxWith("px4");
    const result = await cmdCancelCalibration(ctx);
    expect(result.success).toBe(true);
    expect(longs[0].command).toBe(MAV_CMD.PREFLIGHT_CALIBRATION);
    expect(longs[0].params.every((p) => p === 0)).toBe(true);
  });

  it("compass calibration still routes per firmware rather than being refused", async () => {
    const px4 = ctxWith("px4");
    await cmdStartCalibration(px4.ctx, "compass");
    expect(px4.longs[0].command).toBe(MAV_CMD.PREFLIGHT_CALIBRATION);

    const ap = ctxWith("ardupilot-copter");
    await cmdStartCalibration(ap.ctx, "compass");
    expect(ap.longs[0].command).toBe(MAV_CMD.ARDUPILOT_START_MAG_CAL);
  });
});

describe("fixed-yaw compass calibration", () => {
  it("reaches the wire on PX4 and ArduPilot with the operator's yaw in param1", async () => {
    for (const fw of ["px4", "ardupilot-copter", "ardupilot-plane"] as const) {
      const { ctx, longs } = ctxWith(fw);
      const result = await cmdStartGnssMagCal(ctx, 137);
      expect(result.success, fw).toBe(true);
      expect(longs, fw).toEqual([{ command: MAV_CMD.FIXED_MAG_CAL_YAW, params: [137, 0, 0, 0, 0, 0, 0] }]);
    }
  });

  it("refuses without a usable yaw instead of calibrating as if the nose faced north", async () => {
    for (const yaw of [Number.NaN, -1, 360]) {
      const { ctx, longs } = ctxWith("px4");
      const result = await cmdStartGnssMagCal(ctx, yaw);
      expect(result.success).toBe(false);
      expect(longs).toHaveLength(0);
    }
  });
});

describe("the motor cut", () => {
  it("refuses and sends nothing when the caller did not confirm", async () => {
    const { ctx, longs } = ctxWith("ardupilot-copter");
    const result = await cmdKillSwitch(ctx, false);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/confirm/i);
    expect(longs).toHaveLength(0);
  });

  it.each([
    "ardupilot-copter", "ardupilot-plane", "ardupilot-rover", "ardupilot-sub", "px4",
  ] as const)("is a disarm forced in flight on %s once confirmed", async (firmware) => {
    const { ctx, longs } = ctxWith(firmware);
    const result = await cmdKillSwitch(ctx, true);
    expect(result.success).toBe(true);
    expect(longs).toEqual([{ command: MAV_CMD.COMPONENT_ARM_DISARM, params: [0, 21196, 0, 0, 0, 0, 0] }]);
  });
});

describe("guidedGoto is ack-tracked and keeps 1e7 precision", () => {
  it("goes out as an ack-tracked COMMAND_INT, not a raw transport write", async () => {
    const { ctx, ints, rawWrites } = ctxWith("ardupilot-copter");
    const result = await cmdGuidedGoto(ctx, 12.9716, 77.5946, 60);

    expect(result.success).toBe(true);
    // The old implementation wrote the frame itself and reported success for
    // reaching the socket.
    expect(rawWrites).toHaveLength(0);
    expect(ints).toHaveLength(1);
    expect(ints[0].command).toBe(MAV_CMD.DO_REPOSITION);
    expect(ints[0].frame).toBe(MAV_FRAME_GLOBAL_RELATIVE_ALT_INT);
  });

  it("carries lat/lon as 1e7 integers, which float32 params cannot hold", async () => {
    const { ctx, ints } = ctxWith("ardupilot-copter");
    const lat = 12.9715987;
    const lon = 77.5945627;
    await cmdGuidedGoto(ctx, lat, lon, 60);

    expect(ints[0].x).toBe(129715987);
    expect(ints[0].y).toBe(775945627);
    expect(ints[0].z).toBe(60);

    // The precision claim: the same value through a float32 param loses
    // roughly a metre, which is why this is a COMMAND_INT.
    const throughFloat32 = new Float32Array([129715987])[0];
    expect(throughFloat32).not.toBe(129715987);
  });

  it("sets the change-mode flag in param2 only when asked to", async () => {
    const { ctx, ints } = ctxWith("ardupilot-copter");
    await cmdGuidedGoto(ctx, 1, 2, 30);
    await cmdGuidedGoto(ctx, 1, 2, 30, { changeMode: false });

    // MAV_DO_REPOSITION_FLAGS_CHANGE_MODE is bit 0 of param2.
    expect(ints[0].params[1]).toBe(1);
    expect(ints[1].params[1]).toBe(0);
  });

  it("leaves loiter radius and yaw to the vehicle (NaN), never commanding north", async () => {
    const { ctx, ints } = ctxWith("px4", 0);
    await cmdGuidedGoto(ctx, 1, 2, 30);
    expect(Number.isNaN(ints[0].params[2])).toBe(true);
    expect(Number.isNaN(ints[0].params[3])).toBe(true);
  });

  it("refuses cleanly when the transport is down", async () => {
    const { ctx, ints } = ctxWith("ardupilot-copter");
    const offline: CommandContext = { ...ctx, transport: null };
    const result = await cmdGuidedGoto(offline, 1, 2, 3);
    expect(result.success).toBe(false);
    expect(result.message).toBe("Not connected");
    expect(ints).toHaveLength(0);
  });
});

describe("the altitude of a guided target is a height above home on every firmware", () => {
  const targets: Array<[string, number, (ctx: CommandContext) => Promise<CommandResult>]> = [
    ["goto", MAV_CMD.DO_REPOSITION, (ctx) => cmdGuidedGoto(ctx, 1, 2, 40)],
    ["orbit", MAV_CMD.DO_ORBIT, (ctx) => cmdOrbit(ctx, 20, 2, 0, 1, 2, 40)],
  ];

  it.each(targets)("%s sends PX4 the home altitude plus the height, in the AMSL frame", async (_label, command, call) => {
    const { ctx, ints } = ctxWith("px4", 912.5);
    expect((await call(ctx)).success).toBe(true);
    expect(ints).toHaveLength(1);
    expect(ints[0]).toMatchObject({ command, x: 10000000, y: 20000000, z: 952.5, frame: MAV_FRAME_GLOBAL });
  });

  it.each(targets)("%s is refused on PX4, sending nothing, while home is unknown", async (_label, _command, call) => {
    const { ctx, ints, rawWrites } = ctxWith("px4", null);
    const result = await call(ctx);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/home/i);
    expect(ints).toHaveLength(0);
    expect(rawWrites).toHaveLength(0);
  });

  it.each(targets)("%s keeps the height and the relative frame on ArduPilot", async (_label, command, call) => {
    const { ctx, ints } = ctxWith("ardupilot-copter", 912.5);
    await call(ctx);
    expect(ints[0]).toMatchObject({ command, z: 40, frame: MAV_FRAME_GLOBAL_RELATIVE_ALT_INT });
  });
});
