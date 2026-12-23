/**
 * @module lib/inav/airframe
 * @description What kind of vehicle an iNav board flies, from the platform
 * type of its active mixer profile.
 * @license GPL-3.0-only
 */

import type { VehicleInfo } from "@/lib/protocol/types";

/** MAV_TYPE_HELICOPTER: the one airframe the class "copter" is too coarse for. */
const MAV_TYPE_HELICOPTER = 4;

/** By `flyingPlatformType_e`: multirotor, airplane, helicopter, tricopter, rover, boat. */
const CLASSES = ["copter", "plane", "copter", "copter", "rover", "rover"] as const;
const HELICOPTER = 2;

/** `platformType` is null when the board did not say. */
export function inavAirframe(platformType: number | null): Pick<VehicleInfo, "vehicleClass" | "vehicleType"> {
  return {
    vehicleClass: platformType === null ? "unknown" : (CLASSES[platformType] ?? "unknown"),
    vehicleType: platformType === HELICOPTER ? MAV_TYPE_HELICOPTER : 0,
  };
}
