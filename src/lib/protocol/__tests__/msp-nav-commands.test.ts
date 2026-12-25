/**
 * @license GPL-3.0-only
 *
 * iNav flies autonomous navigation through AUX mode ranges, the same mechanism
 * arming uses. A command raises its own mode's switch, takes the other
 * navigation switches down in the same frame, and reports what the aircraft
 * then says it is flying: iNav obeys the highest navigation switch that is on,
 * so a pause that left the mission switch up would change nothing.
 */

import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";

import {
  mspReturnToLaunch,
  mspLand,
  mspTakeoff,
  mspPauseMission,
  mspResumeMission,
  mspGuidedGoto,
} from "../msp-adapter/nav-modes";
import type { MspCommandContext } from "../msp-adapter/command-context";
import { createMspTelemetryState, dispatchMspTelemetry } from "../msp-adapter/telemetry";
import { createCallbackStore } from "../mavlink-adapter/callbacks";
import { MSP } from "../msp/msp-constants";
import { INAV_MSP } from "../msp/msp-decoders-inav";
import { MspRcOverride } from "../msp/msp-rc-override";
import { BOX_ARM, boxesAt } from "../msp/msp-switch-plan";
import type { ModeRange } from "../msp/msp-mode-map";
import type { FirmwareType, CommandResult, UnifiedFlightMode, VehicleInfo } from "../types";
import { computeMissionState, EMPTY_INPUTS, type MissionInputs } from "@/lib/mission/mission-state";

/** iNav permanent box ids, from `inav/src/main/fc/fc_msp_box.c`: what `MSP_MODE_RANGES` carries. */
const ALTHOLD = 3;
const RTH = 10;
const POSHOLD = 11;
const WAYPOINT = 28;
const LAUNCH = 36;
const COURSE_HOLD = 45;
const MC_BRAKING = 46;
const USER1 = 47;

/** iNav's own order: the first of these that is on is the mode it flies. */
const FLOWN: ReadonlyArray<readonly [number, UnifiedFlightMode]> = [
  [LAUNCH, "TAKEOFF"], [RTH, "RTL"], [WAYPOINT, "MISSION"], [POSHOLD, "POSHOLD"], [ALTHOLD, "ALT_HOLD"],
];

function range(boxId: number, auxChannel = 1, rangeStart = 1700, rangeEnd = 2100): ModeRange {
  return { boxId, auxChannel, rangeStart, rangeEnd };
}

/** An aircraft behind the override: it flies the mode its switches select, except those in `unable`. */
function aircraft(ranges: ModeRange[], { firmwareType = "inav" as FirmwareType, unable = [] as number[], silent = false } = {}) {
  let values: number[] = [];
  const rc = new MspRcOverride({
    send: (p) => { values = Array.from({ length: p.length / 2 }, (_, i) => p[i * 2] | (p[i * 2 + 1] << 8)); },
    modeRanges: ranges,
    rxMspEnabled: true,
  });
  const on = () => new Set(values.slice(4).flatMap((pwm, aux) => [...boxesAt(ranges, aux, pwm)]));
  const mode = () => FLOWN.find(([box]) => on().has(box) && !unable.includes(box))?.[1] ?? "UNKNOWN";
  let count = 0;
  const ctx: MspCommandContext = {
    queue: {} as MspCommandContext["queue"],
    modeRanges: ranges,
    rc,
    firmwareType,
    isArmed: () => true,
    status: () => (silent ? null : { mode: mode(), count: ++count }),
  };
  return { ctx, rc, on, mode, sentNothing: () => values.length === 0, throttle: () => values[2] };
}

/** Run a command through its whole wait for the status. */
async function settled(result: Promise<CommandResult>): Promise<CommandResult> {
  await vi.advanceTimersByTimeAsync(3000);
  return result;
}

const crafts: MspRcOverride[] = [];
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  for (const rc of crafts.splice(0)) rc.destroy();
  vi.useRealTimers();
});
function fly(...args: Parameters<typeof aircraft>) {
  const craft = aircraft(...args);
  crafts.push(craft.rc);
  return craft;
}

describe("iNav navigation commands over AUX ranges", () => {
  it.each<[string, number, (c: MspCommandContext) => Promise<CommandResult>]>([
    ["return to home", RTH, (c) => mspReturnToLaunch(c)],
    ["takeoff", LAUNCH, (c) => mspTakeoff(c, 10)],
    ["resume mission", WAYPOINT, (c) => mspResumeMission(c)],
    ["pause mission", POSHOLD, (c) => mspPauseMission(c)],
  ])("drives %s through its assigned switch", async (_label, boxId, run) => {
    const { ctx, on } = fly([range(boxId, 2)]);
    expect((await settled(run(ctx))).success).toBe(true);
    expect([...on()]).toEqual([boxId]);
  });

  it("pauses by taking the mission switch down in the frame that raises position hold", async () => {
    const { ctx, rc, on, mode, throttle } = fly([range(BOX_ARM, 0), range(WAYPOINT, 1), range(POSHOLD, 2)]);
    rc.setAux(0, 1900);
    await settled(mspResumeMission(ctx));
    expect(mode()).toBe("MISSION");
    expect((await settled(mspPauseMission(ctx))).success).toBe(true);
    expect([...on()].sort((a, b) => a - b)).toEqual([BOX_ARM, POSHOLD]);
    // Position hold sinks on an idle throttle.
    expect(throttle()).toBe(1500);
    await settled(mspResumeMission(ctx));
    expect(mode()).toBe("MISSION");
  });

  it("picks the position of a three-way switch that selects only the asked mode", async () => {
    const { ctx, on } = fly([range(POSHOLD, 1, 1300, 1700), range(WAYPOINT, 1, 1700, 2100), range(WAYPOINT, 1, 1600, 1700)]);
    await settled(mspPauseMission(ctx));
    expect([...on()]).toEqual([POSHOLD]);
  });

  it("never moves the arm switch to reach a mode that shares its channel", async () => {
    const shared = fly([range(BOX_ARM, 0, 1300, 2100), range(RTH, 0, 1800, 2100), range(WAYPOINT, 1)]);
    shared.rc.setAux(0, 1500);
    expect((await settled(mspReturnToLaunch(shared.ctx))).success).toBe(true);
    expect(shared.on().has(BOX_ARM)).toBe(true);

    const apart = fly([range(BOX_ARM, 0, 1700, 2100), range(RTH, 0, 1300, 1700)]);
    apart.rc.setAux(0, 1900);
    expect((await settled(mspReturnToLaunch(apart.ctx))).success).toBe(false);
    expect([...apart.on()]).toEqual([BOX_ARM]);
  });

  it("reports a mode the aircraft did not enter, and puts the switches back", async () => {
    const { ctx, on } = fly([range(WAYPOINT, 1), range(POSHOLD, 2)], { unable: [POSHOLD] });
    await settled(mspResumeMission(ctx));
    const result = await settled(mspPauseMission(ctx));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/did not engage/);
    expect([...on()]).toEqual([WAYPOINT]);
  });

  it("leaves the switch up when the aircraft says nothing either way", async () => {
    const { ctx, on } = fly([range(RTH, 1)], { silent: true });
    const result = await settled(mspReturnToLaunch(ctx));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/not confirmed/);
    expect([...on()]).toEqual([RTH]);
  });

  it("does not undo a newer command", async () => {
    const { ctx, on } = fly([range(WAYPOINT, 1), range(POSHOLD, 2), range(RTH, 3)], { unable: [POSHOLD] });
    const pause = mspPauseMission(ctx);
    await vi.advanceTimersByTimeAsync(500);
    const home = mspReturnToLaunch(ctx);
    expect((await settled(pause)).message).toBe("superseded");
    expect((await home).success).toBe(true);
    expect([...on()]).toEqual([RTH]);
  });

  it("refuses with the missing mode named when no switch is assigned", async () => {
    const { ctx, sentNothing } = fly([range(POSHOLD)]);
    const result = await mspReturnToLaunch(ctx);
    expect(result.success).toBe(false);
    expect(sentNothing()).toBe(true);
    expect(result.message).toMatch(/RTH/i);
  });

  it("refuses a landing command by naming what iNav does instead", async () => {
    const result = await mspLand(fly([range(RTH)]).ctx);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/return/i);
  });

  it("refuses a guided goto by naming the reason", async () => {
    const result = await mspGuidedGoto(fly([range(RTH)]).ctx, 0, 0, 0);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/mission|waypoint/i);
  });

  it("does not drive a switch on a firmware without navigation modes", async () => {
    const { ctx, sentNothing } = fly([range(RTH)], { firmwareType: "betaflight" });
    expect((await mspReturnToLaunch(ctx)).success).toBe(false);
    expect(sentNothing()).toBe(true);
  });

  it("reports not connected before a link exists", async () => {
    const result = await mspReturnToLaunch({ ...fly([range(RTH)]).ctx, queue: null });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/not connected/i);
  });

  it("surfaces a latched motor cut rather than reporting success", async () => {
    const { ctx, rc } = fly([range(RTH)]);
    rc.engageCut();
    const result = await mspReturnToLaunch(ctx);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/cut/);
  });

  it.each<[string, number, (c: MspCommandContext) => Promise<CommandResult>]>([
    ["return to home", COURSE_HOLD, (c) => mspReturnToLaunch(c)],
    ["takeoff", USER1, (c) => mspTakeoff(c, 10)],
    ["resume mission", MC_BRAKING, (c) => mspResumeMission(c)],
  ])("refuses %s rather than driving the wrong box", async (_label, wrongBoxId, run) => {
    // Only the WRONG box has a switch assigned. The command must refuse and
    // name the missing mode, never engage the box that happens to be there.
    const { ctx, sentNothing } = fly([range(wrongBoxId, 2)]);
    expect((await run(ctx)).success).toBe(false);
    expect(sentNothing()).toBe(true);
  });
});

describe("iNav mission state from MSP telemetry", () => {
  const BOX_IDS = [BOX_ARM, RTH, POSHOLD, WAYPOINT];
  const info = { firmwareType: "inav" } as VehicleInfo;

  /** MSP_STATUS_EX with these boxes on. */
  function status(...on: number[]): Uint8Array {
    const p = new Uint8Array(17);
    new DataView(p.buffer).setUint32(6, on.reduce((bits, box) => bits | (1 << BOX_IDS.indexOf(box)), 0), true);
    return p;
  }

  it("follows the flight controller's own mission through a pause", () => {
    const cbs = createCallbackStore();
    const telemetry = createMspTelemetryState();
    let inputs: MissionInputs = { ...EMPTY_INPUTS, firmware: "inav" };
    let progress = 0;
    cbs.heartbeatCallbacks.push((hb) => { inputs = { ...inputs, armed: hb.armed, customMode: hb.customMode ?? null }; });
    cbs.missionProgressCallbacks.push((m) => {
      progress++;
      inputs = { ...inputs, seq: m.currentSeq, total: m.total ?? 0, missionState: m.missionState ?? null, missionCurrentAt: Date.now() };
    });
    const feed = (command: number, payload: Uint8Array) => dispatchMspTelemetry(command, payload, cbs, info, BOX_IDS, telemetry);
    const state = () => {
      feed(INAV_MSP.MSP_NAV_STATUS, new Uint8Array([3, 0, 1, 2, 0, 0, 0]));
      const r = computeMissionState(inputs, Date.now());
      inputs = { ...inputs, latched: r.latched };
      return r.status;
    };

    feed(MSP.MSP_STATUS_EX, status(BOX_ARM, WAYPOINT));
    state();
    // Nothing is said about a mission before its length is known.
    expect(progress).toBe(0);
    // Reserved, most the FC can hold, valid, count.
    feed(INAV_MSP.MSP_WP_GETINFO, new Uint8Array([0, 120, 1, 5]));
    expect(state()).toMatchObject({ state: "active", seq: 1, total: 5 });
    feed(MSP.MSP_STATUS_EX, status(BOX_ARM, POSHOLD));
    expect(state().state).toBe("paused");
    feed(MSP.MSP_STATUS_EX, status(BOX_ARM, WAYPOINT));
    expect(state().state).toBe("active");
  });
});
