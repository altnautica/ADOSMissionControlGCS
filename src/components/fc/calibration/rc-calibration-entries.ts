/**
 * @module fc/calibration/rc-calibration-entries
 * @description Which channel each stick is on, and the RCn_MIN/MAX/TRIM writes
 * a capture gives. A channel is only written when the capture saw it travel:
 * one the receiver never reported keeps its inverted start values, and one
 * that was left alone only shows its noise. Neither is an end point.
 * @license GPL-3.0-only
 */

import type { ParamBatchEntry } from "@/lib/fc/param-write";
import type { VehicleClass } from "@/lib/protocol/types";

/** The vehicle's values by parameter name. */
export interface CurrentValues {
  get(name: string): number | undefined;
}

export interface RcChannelCapture {
  min: number;
  max: number;
  trim: number;
}

/** Channels that have end points of their own on every firmware. */
export const RC_CHANNEL_COUNT = 16;

/** Least travel, in µs, that counts as having moved a control. */
export const MIN_TRAVEL_US = 200;

export type StickAxis = "roll" | "pitch" | "throttle" | "yaw";

/** Name on ArduPilot, name on PX4, and the channel both use unless told otherwise. */
const STICKS: readonly (readonly [axis: StickAxis, ardupilot: string, px4: string, usual: number])[] = [
  ["roll", "RCMAP_ROLL", "RC_MAP_ROLL", 1],
  ["pitch", "RCMAP_PITCH", "RC_MAP_PITCH", 2],
  ["throttle", "RCMAP_THROTTLE", "RC_MAP_THROTTLE", 3],
  ["yaw", "RCMAP_YAW", "RC_MAP_YAW", 4],
];

/**
 * The 1-based channel of each stick. One the vehicle has switched off (PX4
 * stores 0) is left out: a guess would take a switch for a stick. A rover is
 * steered and throttled, so its other two channels may be anything.
 */
export function stickAxes(values: CurrentValues, vehicleClass: VehicleClass | null): ReadonlyMap<number, StickAxis> {
  const axes = new Map<number, StickAxis>();
  for (const [axis, ardupilot, px4, usual] of STICKS) {
    if (vehicleClass === "rover" && (axis === "pitch" || axis === "yaw")) continue;
    const channel = values.get(ardupilot) ?? values.get(px4) ?? usual;
    if (channel > 0 && channel <= RC_CHANNEL_COUNT) axes.set(channel, axis);
  }
  return axes;
}

export function rcCalibrationEntries(
  captures: readonly RcChannelCapture[],
  current: CurrentValues,
): ParamBatchEntry[] {
  const entries: ParamBatchEntry[] = [];
  captures.forEach((ch, i) => {
    if (ch.max - ch.min < MIN_TRAVEL_US) return;
    const n = i + 1;
    const trim = Math.min(Math.max(ch.trim, ch.min), ch.max);
    const values: [string, number][] = [
      [`RC${n}_MIN`, ch.min],
      [`RC${n}_MAX`, ch.max],
      [`RC${n}_TRIM`, trim],
    ];
    for (const [name, value] of values) {
      entries.push({ name, value, oldValue: current.get(name) });
    }
  });
  return entries;
}
