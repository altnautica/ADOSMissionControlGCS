/**
 * How a flying demo vehicle turns, banks and pitches from one tick to the
 * next. Its loop changes course at once at a waypoint; the vehicle comes round
 * to the new course at a rate a real one can hold.
 *
 * @license GPL-3.0-only
 */

import type { MockFirmware } from "./mock-firmware";

const DEG_TO_RAD = Math.PI / 180;

/** Fastest a demo vehicle turns, rolls and pitches, degrees per second. */
export const MAX_TURN_DPS = 30;
const MAX_ROLL_DPS = 45;
const MAX_PITCH_DPS = 15;

/** Angles in degrees; rates in radians per second, as ATTITUDE carries them. */
export interface DemoAttitude {
  roll: number;
  pitch: number;
  heading: number;
  rollRate: number;
  pitchRate: number;
  yawRate: number;
}

/** What the vehicle is steering for, degrees: its course, its bank at the fastest turn, its pitch. */
export interface AttitudeTarget {
  course: number;
  bank: number;
  pitch: number;
}

const within = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));

/** The shorter way round from one heading to another, -180 to 180 degrees. */
export function headingChange(from: number, to: number): number {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

/** The attitude `seconds` after `last`; the target itself on the first tick. */
export function stepAttitude(last: DemoAttitude | null, target: AttitudeTarget, seconds: number): DemoAttitude {
  if (!last) return { roll: 0, pitch: target.pitch, heading: target.course, rollRate: 0, pitchRate: 0, yawRate: 0 };
  const turn = within(headingChange(last.heading, target.course), MAX_TURN_DPS * seconds);
  const bank = (target.bank * turn) / (MAX_TURN_DPS * seconds);
  const roll = within(bank - last.roll, MAX_ROLL_DPS * seconds);
  const pitch = within(target.pitch - last.pitch, MAX_PITCH_DPS * seconds);
  const rate = (change: number): number => (change / seconds) * DEG_TO_RAD;
  return {
    roll: last.roll + roll,
    pitch: last.pitch + pitch,
    heading: (last.heading + turn + 360) % 360,
    rollRate: rate(roll),
    pitchRate: rate(pitch),
    yawRate: rate(turn),
  };
}

/** Nose down to fly forward on rotors; on a wing, nose up, more so to climb. Degrees. */
export function cruisePitch(firmware: MockFirmware | undefined, climbRate: number): number {
  if (firmware !== "px4-vtol" && !firmware?.startsWith("ardupilot-plane")) return -4;
  return climbRate > 0 ? 6 : climbRate < 0 ? -2 : 2;
}
