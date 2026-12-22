/**
 * @module fc/visuals/airframe-geometry
 * @description Where the motors are, from whatever the vehicle reports:
 * ArduPilot's frame class and type, PX4's rotor positions, Betaflight's mixer,
 * or nothing. Pure.
 * @license GPL-3.0-only
 */

import { getMotorLayout, motorBodyPosition } from "@/lib/motor-layouts";
import type { FcValues } from "./types";

export interface Rotor {
  /** Motor number as the firmware counts it. */
  number: number;
  /** -1..1, positive to the right. */
  x: number;
  /** -1..1, positive toward the nose. */
  y: number;
  spin: "CW" | "CCW" | null;
  isServo: boolean;
  /** A submarine's thruster: it pushes up and down, or along the hull. */
  thruster?: "vertical" | "horizontal";
}

export type Silhouette = "multirotor" | "plane" | "vtol" | "tailsitter" | "heli" | "rover" | "boat" | "sub";

const MAX_PX4_ROTORS = 12;

/** Betaflight's quads (`mixerMode_e` 3, 26 and 2): right, forward, and the default spin with propellers turning in. */
const BF_MIXERS: Partial<Record<number, readonly (readonly [x: number, y: number, spin: "CW" | "CCW"])[]>> = {
  3: [[0.7, -0.7, "CW"], [0.7, 0.7, "CCW"], [-0.7, -0.7, "CCW"], [-0.7, 0.7, "CW"]],
  26: [[-0.7, 0.7, "CW"], [0.7, 0.7, "CCW"], [0.7, -0.7, "CW"], [-0.7, -0.7, "CCW"]],
  2: [[0, -1, "CW"], [1, 0, "CCW"], [-1, 0, "CCW"], [0, 1, "CW"]],
};

const thruster = (thrust: "vertical" | "horizontal") => (x: number, y: number, i: number): Rotor => ({
  number: i, x, y, spin: null, isServo: false, thruster: thrust,
});
const along = thruster("horizontal");
const lift = thruster("vertical");
const CORNERS = [along(0.62, 0.86, 1), along(-0.62, 0.86, 2), along(0.62, -0.86, 3), along(-0.62, -0.86, 4)];

/** ArduSub's two vectored frames, by FRAME_CONFIG; the others have no fixed drawing. */
const SUB_FRAMES: Partial<Record<number, readonly Rotor[]>> = {
  1: [...CORNERS, lift(0.74, 0, 5), lift(-0.74, 0, 6)],
  2: [...CORNERS, lift(0.74, 0.32, 5), lift(-0.74, 0.32, 6), lift(0.74, -0.32, 7), lift(-0.74, -0.32, 8)],
};

export const thrustersOf = (values: FcValues): readonly Rotor[] => SUB_FRAMES[values.get("FRAME_CONFIG") ?? -1] ?? [];

/** Scales positions so the outermost rotor sits on the unit circle. */
function normalise(rotors: Rotor[]): Rotor[] {
  const reach = Math.max(...rotors.map((r) => Math.hypot(r.x, r.y)));
  return reach > 0 ? rotors.map((r) => ({ ...r, x: r.x / reach, y: r.y / reach })) : rotors;
}

export function rotorsOf(values: FcValues): Rotor[] {
  const frameClass = values.get("FRAME_CLASS") ?? values.get("Q_FRAME_CLASS");
  if (frameClass !== undefined) {
    const frameType = values.get("FRAME_TYPE") ?? values.get("Q_FRAME_TYPE") ?? 0;
    const layout = getMotorLayout(frameClass, frameType);
    if (!layout) return [];
    return normalise(
      layout.motors.map((m) => {
        const { forward, right } = motorBodyPosition(m);
        return { number: m.number, x: right, y: forward, spin: m.rotation === "?" ? null : m.rotation, isServo: m.isServo === true };
      }),
    );
  }
  const quad = BF_MIXERS[values.get("BF_MIXER") ?? -1];
  if (quad) {
    const reversed = values.get("BF_MIXER_YAW_REVERSED") === 1;
    return quad.map(([x, y, spin], i) => ({ number: i + 1, x, y, spin: (spin === "CW") === reversed ? "CCW" : "CW", isServo: false }));
  }
  const count = Math.min(values.get("CA_ROTOR_COUNT") ?? 0, MAX_PX4_ROTORS);
  const rotors: Rotor[] = [];
  for (let i = 0; i < count; i++) {
    const px = values.get(`CA_ROTOR${i}_PX`);
    const py = values.get(`CA_ROTOR${i}_PY`);
    if (px === undefined || py === undefined) continue;
    // PX4 gives a counter-clockwise rotor a positive moment coefficient.
    const km = values.get(`CA_ROTOR${i}_KM`);
    rotors.push({ number: i + 1, x: py, y: px, spin: km === undefined || km === 0 ? null : km > 0 ? "CCW" : "CW", isServo: false });
  }
  return rotors.length > 0 ? normalise(rotors) : [];
}

/** Frame classes that are helicopters. */
export const HELI_CLASSES: readonly number[] = [6, 11, 13];

export function silhouetteOf(values: FcValues, vehicleClass: string | null): Silhouette {
  if (values.get("Q_TAILSIT_ENABLE") === 1 || values.get("VT_TYPE") === 0) return "tailsitter";
  if (vehicleClass === "vtol" || values.get("Q_ENABLE") === 1 || values.has("VT_TYPE")) return "vtol";
  if (vehicleClass === "plane") return "plane";
  if (vehicleClass === "sub") return "sub";
  if (vehicleClass === "rover") return values.get("FRAME_CLASS") === 2 ? "boat" : "rover";
  const frameClass = values.get("FRAME_CLASS");
  if (frameClass !== undefined && HELI_CLASSES.includes(frameClass)) return "heli";
  return "multirotor";
}
