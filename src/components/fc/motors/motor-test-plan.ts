/**
 * @module fc/motors/motor-test-plan
 * @description What a motor test may be asked to spin. ArduPilot takes a
 * position in its own test order, which is not the motor number: on a quad X
 * the second position is motor 4. The plan pairs each motor with the position
 * that spins it. Pure.
 * @license GPL-3.0-only
 */

import type { VehicleClass } from "@/lib/protocol/types";
import { getMotorLayout, motorBodyPosition, type MotorPosition } from "@/lib/motor-layouts";
import { isHelicopter } from "../visuals/airframe-geometry";
import type { FcValues } from "../visuals/types";

export type MotorPlace =
  | "frontLeft" | "front" | "frontRight" | "left" | "center" | "right" | "rearLeft" | "rear" | "rearRight";

/** Mixer factors below this are rounding, not an offset from the centre line. */
const ON_CENTRE_LINE = 0.05;

/** Where a motor sits, as an operator standing behind the vehicle says it. */
function motorPlace(motor: MotorPosition): MotorPlace {
  const { forward, right } = motorBodyPosition(motor);
  const side = Math.abs(right) < ON_CENTRE_LINE ? "" : right > 0 ? "Right" : "Left";
  if (Math.abs(forward) < ON_CENTRE_LINE) return side === "" ? "center" : side === "Right" ? "right" : "left";
  return `${forward > 0 ? "front" : "rear"}${side}`;
}

/** ArduRover tests functions, not motors; in the order it numbers them from 1. */
export const ROVER_DRIVES = ["throttle", "steering", "leftThrottle", "rightThrottle"] as const;

/** `position` is what the command carries. */
export type MotorTestTarget =
  | { position: number; motor: number; place: MotorPlace }
  | { position: number; drive: (typeof ROVER_DRIVES)[number] }
  | { position: number };

export interface MotorTestPlan {
  /**
   * `positions`: the frame is not known, so only the order can be offered.
   * `unsupported`: the firmware does not take the test in this form.
   * `none`: the vehicle has no motors the test applies to.
   */
  kind: "motors" | "drives" | "positions" | "unsupported" | "none";
  targets: readonly MotorTestTarget[];
}

export interface MotorTestVehicle {
  vehicleClass: VehicleClass | null | undefined;
  /** MAV_TYPE. */
  vehicleType: number | null | undefined;
}

/** Positions offered while the frame is unknown. */
const UNKNOWN_POSITIONS = 8;

export function motorTestPlan(vehicle: MotorTestVehicle, params: FcValues | null): MotorTestPlan {
  const { vehicleClass, vehicleType } = vehicle;
  if (vehicleClass === "rover") return { kind: "drives", targets: ROVER_DRIVES.map((drive, i) => ({ position: i + 1, drive })) };
  const winged = vehicleClass === "plane" || vehicleClass === "vtol";
  if (vehicleClass === "sub" || (!winged && isHelicopter(vehicleType, params))) return { kind: "unsupported", targets: [] };
  // Only the lift motors of a quadplane take the test.
  if (winged && params && !params.get("Q_ENABLE")) return { kind: "none", targets: [] };

  const prefix = winged ? "Q_" : "";
  const frameClass = params?.get(`${prefix}FRAME_CLASS`);
  const frameType = params?.get(`${prefix}FRAME_TYPE`);
  const layout = frameClass !== undefined && frameType !== undefined ? getMotorLayout(frameClass, frameType) : null;
  if (!layout) return { kind: "positions", targets: Array.from({ length: UNKNOWN_POSITIONS }, (_, i) => ({ position: i + 1 })) };
  return {
    kind: "motors",
    targets: layout.motors
      .filter((motor) => !motor.isServo)
      .map((motor) => ({ position: motor.testOrder, motor: motor.number, place: motorPlace(motor) })),
  };
}
