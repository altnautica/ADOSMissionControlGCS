/**
 * @license GPL-3.0-only
 *
 * What a stick position means on the wire depends on the vehicle: a rover's
 * throttle is centred on 0, everyone else's on 500, and only some firmwares
 * read "axis not provided" as letting go.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArduCopterHandler, ArduPlaneHandler, ArduRoverHandler, ArduSubHandler, createFirmwareHandler } from "../firmware/ardupilot";
import { PX4Handler } from "../firmware/px4";
import { ManualSticks } from "../mavlink-adapter/manual-sticks";
import type { FirmwareHandler, Transport } from "../types";

const MAV_AUTOPILOT_ARDUPILOTMEGA = 3;
const MAV_AUTOPILOT_PX4 = 12;
const MAV_TYPE_GROUND_ROVER = 10;
const MAV_TYPE_SURFACE_BOAT = 11;

const NONE = 32767;
const LET_GO = [NONE, NONE, NONE, NONE];

/** Sticks for one vehicle, and the [x, y, z, r] of every frame written. */
function sticksFor(firmwareHandler: FirmwareHandler) {
  const frames: number[][] = [];
  const transport = {
    isConnected: true,
    send: (frame: Uint8Array) => {
      // A v2 frame leaves trailing zero bytes off its payload.
      const payload = new Uint8Array(11);
      payload.set(frame.subarray(10, 10 + frame[1]));
      const dv = new DataView(payload.buffer);
      frames.push([0, 2, 4, 6].map((at) => dv.getInt16(at, true)));
    },
  } as unknown as Transport; // the two members the sender touches
  const sticks = new ManualSticks(() => ({ transport, firmwareHandler, targetSysId: 1, sysId: 255, compId: 190 }));
  return { sticks, frames };
}

const rover = createFirmwareHandler(MAV_AUTOPILOT_ARDUPILOTMEGA, MAV_TYPE_GROUND_ROVER);
const boat = createFirmwareHandler(MAV_AUTOPILOT_ARDUPILOTMEGA, MAV_TYPE_SURFACE_BOAT);
const px4Rover = createFirmwareHandler(MAV_AUTOPILOT_PX4, MAV_TYPE_GROUND_ROVER);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("throttle", () => {
  it.each<[string, FirmwareHandler, number, number, number]>([
    ["ArduRover", rover, -1000, 0, 1000],
    ["ArduPilot boat", boat, -1000, 0, 1000],
    ["ArduCopter", new ArduCopterHandler(), 0, 500, 1000],
    ["ArduPlane", new ArduPlaneHandler(), 0, 500, 1000],
    ["ArduSub", new ArduSubHandler(), 0, 500, 1000],
    ["PX4 copter", new PX4Handler(), 0, 500, 1000],
    ["PX4 rover", px4Rover, 0, 500, 1000],
  ])("%s: stick down, centred and up", (_name, handler, down, centre, up) => {
    const { sticks, frames } = sticksFor(handler);
    for (const throttle of [0, 0.5, 1]) sticks.send(0.25, -0.5, throttle, 1, 0);
    expect(frames).toEqual([down, centre, up].map((z) => [-500, 250, z, 1000]));
  });
});

describe("release", () => {
  it.each<[string, FirmwareHandler]>([
    ["ArduCopter", new ArduCopterHandler()],
    ["ArduPlane", new ArduPlaneHandler()],
  ])("%s clears the override at once", (_name, handler) => {
    const { sticks, frames } = sticksFor(handler);
    sticks.release();
    expect(frames).toEqual([LET_GO]);
  });

  it.each<[string, FirmwareHandler]>([
    ["ArduSub", new ArduSubHandler()],
    ["PX4 copter", new PX4Handler()],
    ["PX4 rover", px4Rover],
  ])("%s gets centred sticks", (_name, handler) => {
    const { sticks, frames } = sticksFor(handler);
    sticks.release();
    vi.runAllTimers();
    expect(frames).toEqual([[0, 0, 500, 0]]);
  });

  it.each<[string, FirmwareHandler]>([
    ["ArduRover", rover],
    ["ArduPilot boat", boat],
  ])("%s is stopped first, then cleared once it has read that", (_name, handler) => {
    const { sticks, frames } = sticksFor(handler);
    for (let i = 0; i < 3; i++) sticks.release();
    // Two passes of its 50 Hz RC read.
    vi.advanceTimersByTime(40);
    expect(frames).toEqual([[0, 0, 0, 0]]);
    vi.runAllTimers();
    expect(frames.slice(1)).toEqual([LET_GO, LET_GO, LET_GO]);
  });

  it("a rover's sticks taken up again are not cleared", () => {
    const { sticks, frames } = sticksFor(new ArduRoverHandler());
    sticks.release();
    sticks.send(0, 0, 1, 0, 0);
    vi.runAllTimers();
    expect(frames).toEqual([[0, 0, 0, 0], [0, 0, 1000, 0]]);
  });
});
