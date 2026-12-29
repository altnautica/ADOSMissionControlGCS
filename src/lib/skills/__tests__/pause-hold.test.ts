/**
 * Pause without the ADOS pilot stops every vehicle: inside its mission where
 * the firmware can, else in the firmware's own holding mode, and Resume puts
 * the vehicle back into the mission from there. Only ArduCopter pauses inside
 * a mission; ArduPlane, ArduSub and PX4 answer that command "unsupported" and
 * used to fly on.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { pauseSkill } from "../builtins/pause";
import { resumeSkill } from "../builtins/resume";
import { forgetDrone, noteFcVtolState } from "../flight-facts";
import type { SkillContext } from "../types";
import { cmdPauseMission, cmdResumeMission, type CommandContext } from "@/lib/protocol/mavlink-adapter/commands";
import { createFirmwareHandlerByType } from "@/lib/protocol/firmware/ardupilot";
import { useMissionStateStore } from "@/lib/mission/mission-state";
import type { CommandResult, FirmwareType } from "@/lib/protocol/types";

const OK: CommandResult = { success: true, resultCode: 0, message: "" };
/** MAV_RESULT values a vehicle answers. */
const DENIED: CommandResult = { success: false, resultCode: 2, message: "Denied" };
const NO_ANSWER: CommandResult = { success: false, resultCode: -1, message: "Command timed out" };

/** MAV_VTOL_STATE values. */
const VTOL_HOVER = 3;
const VTOL_WINGS = 4;

/** A vehicle whose pause command goes through the real MAVLink senders. */
function vehicle(firmware: FirmwareType, pauseAnswer: CommandResult = OK) {
  const sent: string[] = [];
  const handler = createFirmwareHandlerByType(firmware);
  const link = {
    firmwareHandler: handler,
    sendCommandLong: async (command: number, params: number[]) => {
      sent.push(`command ${command} ${params[0]}`);
      return pauseAnswer;
    },
  } as unknown as CommandContext;
  const protocol = {
    pauseMission: () => cmdPauseMission(link),
    resumeMission: () => cmdResumeMission(link),
    setFlightMode: vi.fn(async (mode: string) => {
      sent.push(`mode ${mode}`);
      return OK;
    }),
  };
  const ctx = (over: Partial<SkillContext> = {}): SkillContext => ({
    droneId: "d1",
    protocol: protocol as never,
    armState: "armed",
    flightMode: "AUTO",
    availableModes: handler.getAvailableModes(),
    missionState: "active",
    supports: () => true,
    checklistReady: true,
    confirm: async () => true as never,
    notify: () => undefined,
    ...over,
  });
  return { sent, ctx, protocol };
}

beforeEach(() => {
  forgetDrone("d1");
  useMissionStateStore.getState().clear("d1");
});

describe("Pause in a mission, flown by the flight controller", () => {
  it("pauses ArduCopter inside the mission", async () => {
    const v = vehicle("ardupilot-copter");
    expect(await pauseSkill.activate(v.ctx())).toEqual(OK);
    expect(v.sent).toEqual(["command 193 0"]);
  });

  it.each([
    ["ardupilot-plane", "LOITER"],
    ["ardupilot-rover", "LOITER"],
    ["ardupilot-sub", "POSHOLD"],
    ["px4", "LOITER"],
  ] as const)("holds %s in %s, and sends no command it does not have", async (firmware, mode) => {
    const v = vehicle(firmware);
    expect(await pauseSkill.activate(v.ctx())).toEqual(OK);
    expect(v.sent).toEqual([`mode ${mode}`]);
  });

  it("stops ArduCopter in BRAKE when it refuses the pause (a take-off or a landing in the mission)", async () => {
    const v = vehicle("ardupilot-copter", DENIED);
    expect(await pauseSkill.activate(v.ctx())).toEqual(OK);
    expect(v.sent).toEqual(["command 193 0", "mode BRAKE"]);
  });

  it("reports a pause nobody answered, and changes no mode behind it", async () => {
    const v = vehicle("ardupilot-copter", NO_ANSWER);
    expect(await pauseSkill.activate(v.ctx())).toEqual(NO_ANSWER);
    expect(v.sent).toEqual(["command 193 0"]);
  });

  it("reads the mission as paused only when the vehicle paused inside it", async () => {
    const observe = vi.spyOn(useMissionStateStore.getState(), "observe");
    await pauseSkill.activate(vehicle("ardupilot-plane").ctx());
    expect(observe).not.toHaveBeenCalled();
    await pauseSkill.activate(vehicle("ardupilot-copter").ctx());
    expect(observe).toHaveBeenCalledWith("d1", { apPause: true });
    observe.mockRestore();
  });
});

describe("Pause outside a mission", () => {
  it.each([
    ["ardupilot-copter", "BRAKE"],
    ["ardupilot-plane", "LOITER"],
    ["ardupilot-sub", "POSHOLD"],
    ["px4", "LOITER"],
    ["inav", "LOITER"],
  ] as const)("holds %s in %s", async (firmware, mode) => {
    const v = vehicle(firmware);
    await pauseSkill.activate(v.ctx({ missionState: null, flightMode: "GUIDED" }));
    expect(v.sent).toEqual([`mode ${mode}`]);
  });

  it("is refused, not sent, on a firmware with no holding mode", async () => {
    const v = vehicle("betaflight");
    const r = await pauseSkill.activate(v.ctx({ missionState: null, flightMode: "ACRO" }));
    expect(r).toMatchObject({ success: false, message: "refusal.mode_unavailable" });
    expect(v.sent).toEqual([]);
  });
});

describe("Pause on a VTOL", () => {
  it.each(["active", null] as const)("holds a hovering one in place instead of sending it off on its wings (mission %s)", async (missionState) => {
    noteFcVtolState("d1", VTOL_HOVER);
    const v = vehicle("ardupilot-plane");
    await pauseSkill.activate(v.ctx({ missionState }));
    expect(v.sent).toEqual(["mode QLOITER"]);
  });

  it("circles on the wings", async () => {
    noteFcVtolState("d1", VTOL_WINGS);
    const v = vehicle("ardupilot-plane");
    await pauseSkill.activate(v.ctx());
    expect(v.sent).toEqual(["mode LOITER"]);
  });

  it("uses PX4's Hold in both", async () => {
    noteFcVtolState("d1", VTOL_HOVER);
    const v = vehicle("px4");
    await pauseSkill.activate(v.ctx());
    expect(v.sent).toEqual(["mode LOITER"]);
  });
});

describe("Resume", () => {
  const paused = { missionState: "paused" } as const;

  it("continues ArduCopter inside the mission", async () => {
    const v = vehicle("ardupilot-copter");
    expect(await resumeSkill.activate(v.ctx(paused))).toEqual(OK);
    expect(v.sent).toEqual(["command 193 1"]);
  });

  it("puts a copter that was stopped in BRAKE back into the mission", async () => {
    const v = vehicle("ardupilot-copter", DENIED);
    expect(await resumeSkill.activate(v.ctx({ ...paused, flightMode: "BRAKE" }))).toEqual(OK);
    expect(v.sent).toEqual(["command 193 1", "mode AUTO"]);
  });

  it("does not call a refused continue in AUTO a success: the mode is already set", async () => {
    const v = vehicle("ardupilot-copter", DENIED);
    expect(await resumeSkill.activate(v.ctx(paused))).toEqual(DENIED);
    expect(v.sent).toEqual(["command 193 1"]);
  });

  it.each([
    ["ardupilot-plane", "LOITER"],
    ["px4", "LOITER"],
  ] as const)("puts %s back into the mission", async (firmware, flightMode) => {
    const v = vehicle(firmware);
    expect(await resumeSkill.activate(v.ctx({ ...paused, flightMode }))).toEqual(OK);
    expect(v.sent).toEqual(["mode AUTO"]);
  });
});
