/**
 * @module fc/calibration/calibration-gates
 * @description Which calibrations this vehicle can do. ArduPilot takes some
 * commands without doing anything (an airspeed calibration with no airspeed
 * sensor) and refuses others by vehicle, so a step is offered only where it
 * works. Pure.
 * @license GPL-3.0-only
 */

import type { FirmwareType, VehicleClass } from "@/lib/protocol/types";
import { isHelicopter } from "../visuals/airframe-geometry";
import type { FcValues } from "../visuals/types";

export interface CalibrationGates {
  airspeed: boolean;
  compassmot: boolean;
  /** `boot`: ArduCopter runs it at its next start. `command`: PX4 runs it on request. */
  esc: "boot" | "command" | null;
}

/**
 * MOT_PWM_TYPE of outputs whose end points a speed controller can learn. The
 * brushed type skips the calibration and keeps the setting; a digital signal
 * has no end points.
 */
const ANALOG_OUTPUTS: ReadonlySet<number> = new Set([0, 1, 2, 8, 9]);

/** A switched-on airspeed library with at least one sensor. */
function hasAirspeedSensor(params: FcValues): boolean {
  return params.get("ARSPD_ENABLE") !== 0 && ((params.get("ARSPD_TYPE") ?? 0) > 0 || (params.get("ARSPD2_TYPE") ?? 0) > 0);
}

export function calibrationGates(
  vehicle: { firmwareType: FirmwareType | null; vehicleClass: VehicleClass | null; vehicleType: number | null | undefined },
  /** The vehicle's own values; null until they are read. */
  params: FcValues | null,
): CalibrationGates {
  const { firmwareType, vehicleClass, vehicleType } = vehicle;
  const winged = vehicleClass === "plane" || vehicleClass === "vtol";
  if (firmwareType === "px4") return { airspeed: winged, compassmot: false, esc: "command" };
  const multicopter = firmwareType === "ardupilot-copter" && !isHelicopter(vehicleType, params);
  return {
    airspeed: winged && params !== null && hasAirspeedSensor(params),
    compassmot: multicopter,
    esc: multicopter && params !== null && params.has("ESC_CALIBRATION") && ANALOG_OUTPUTS.has(params.get("MOT_PWM_TYPE") ?? -1) ? "boot" : null,
  };
}
