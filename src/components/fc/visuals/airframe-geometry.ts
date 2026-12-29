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
  /** Which way a submarine's thruster pushes; `along` covers the angled ones. */
  thruster?: "vertical" | "sideways" | "along";
  /** It drives the vehicle ahead, so from above its propeller is edge-on. */
  pusher?: boolean;
}

export type Silhouette = "multirotor" | "plane" | "vtol" | "tailsitter" | "heli" | "rover" | "boat" | "sub";

const MAX_PX4_ROTORS = 12;

/** Betaflight's quads (`mixerMode_e` 3, 26 and 2): right, forward, and the default spin with propellers turning in. */
const BF_MIXERS: Partial<Record<number, readonly (readonly [x: number, y: number, spin: "CW" | "CCW"])[]>> = {
  3: [[0.7, -0.7, "CW"], [0.7, 0.7, "CCW"], [-0.7, -0.7, "CCW"], [-0.7, 0.7, "CW"]],
  26: [[-0.7, 0.7, "CW"], [0.7, 0.7, "CCW"], [0.7, -0.7, "CW"], [-0.7, -0.7, "CCW"]],
  2: [[0, -1, "CW"], [1, 0, "CCW"], [-1, 0, "CCW"], [0, 1, "CW"]],
};

const thruster = (thrust: NonNullable<Rotor["thruster"]>) => (x: number, y: number, number: number): Rotor => ({
  number, x, y, spin: null, isServo: false, thruster: thrust,
});
const along = thruster("along");
const vertical = thruster("vertical");
const sideways = thruster("sideways");
const CORNERS = [along(0.62, 0.86, 1), along(-0.62, 0.86, 2), along(0.62, -0.86, 3), along(-0.62, -0.86, 4)];
const DRIVE = [along(0.74, -0.62, 1), along(-0.74, -0.62, 2)];

/**
 * ArduSub's thrusters by FRAME_CONFIG. Sides and ends follow from the roll,
 * pitch and yaw factors of its motor matrix (AP_Motors6DOF.cpp). A pair that
 * only drives ahead has no lengthwise place there, so it is drawn aft. The
 * 90-degree frame (3) is left out: the matrix does not tell its two sideways
 * thrusters apart. A custom frame (7) has no matrix to read.
 */
const SUB_FRAMES: Partial<Record<number, readonly Rotor[]>> = {
  0: [...DRIVE, vertical(0.74, 0.32, 3), vertical(-0.74, 0.32, 4), vertical(0, -0.62, 5), sideways(0, 0, 6)],
  1: [...CORNERS, vertical(0.74, 0, 5), vertical(-0.74, 0, 6)],
  2: [...CORNERS, vertical(0.74, 0.32, 5), vertical(-0.74, 0.32, 6), vertical(0.74, -0.32, 7), vertical(-0.74, -0.32, 8)],
  4: [...DRIVE, vertical(0, 0, 3)],
  5: [...DRIVE, vertical(0.74, 0, 3), vertical(-0.74, 0, 4)],
  6: [...DRIVE, vertical(0.74, 0, 3), vertical(-0.74, 0, 4), sideways(0, 0, 5)],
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
    // PX4's thrust axis points up (z of -1) unless it is set otherwise.
    const ahead = values.get(`CA_ROTOR${i}_AX`) ?? 0;
    const up = Math.abs(values.get(`CA_ROTOR${i}_AZ`) ?? -1);
    rotors.push({ number: i + 1, x: py, y: px, spin: km === undefined || km === 0 ? null : km > 0 ? "CCW" : "CW", isServo: false, pusher: ahead > up });
  }
  return rotors.length > 0 ? normalise(rotors) : [];
}

/** Frame classes that are helicopters. */
export const HELI_CLASSES: readonly number[] = [6, 11, 13];
/** MAV_TYPE_HELICOPTER. */
const MAV_HELICOPTER = 4;

/** A helicopter by its own report or by its frame class: it has a swashplate where others have motors. */
export function isHelicopter(vehicleType: number | null | undefined, params: Pick<FcValues, "get"> | null): boolean {
  return vehicleType === MAV_HELICOPTER || HELI_CLASSES.includes(params?.get("FRAME_CLASS") ?? -1);
}

/** A plane's one motor, whose place its firmware does not report: drawn as the usual nose propeller. */
export const NOSE_MOTOR: Rotor = { number: 1, x: 0, y: 1.12, spin: null, isServo: false, pusher: true };

/**
 * The vehicle has motors, and nothing it reports says where they are.
 * `reported` counts the motors in the live output of a firmware that names
 * neither a frame nor rotor positions.
 */
export function motorsUnplaced(values: FcValues, vehicleClass: string | null, reported = 0): boolean {
  if (vehicleClass === "rover") return false;
  if (vehicleClass === "sub") return values.has("FRAME_CONFIG") && thrustersOf(values).length === 0;
  const frameClass = values.get("FRAME_CLASS") ?? values.get("Q_FRAME_CLASS") ?? 0;
  if (HELI_CLASSES.includes(frameClass)) return false;
  const some = [frameClass, values.get("BF_MIXER"), values.get("CA_ROTOR_COUNT"), reported].some((n) => (n ?? 0) > 0);
  return some && rotorsOf(values).length === 0;
}

export function silhouetteOf(values: FcValues, vehicleClass: string | null): Silhouette {
  // Q_TAILSIT_ENABLE 2 is a tailsitter that hovers on its motors alone.
  if ((values.get("Q_TAILSIT_ENABLE") ?? 0) > 0 || values.get("VT_TYPE") === 0) return "tailsitter";
  if (vehicleClass === "vtol" || values.get("Q_ENABLE") === 1 || values.has("VT_TYPE")) return "vtol";
  if (vehicleClass === "plane") return "plane";
  if (vehicleClass === "sub") return "sub";
  if (vehicleClass === "rover") return values.get("FRAME_CLASS") === 2 ? "boat" : "rover";
  const frameClass = values.get("FRAME_CLASS");
  if (frameClass !== undefined && HELI_CLASSES.includes(frameClass)) return "heli";
  return "multirotor";
}
