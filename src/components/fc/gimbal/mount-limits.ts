/**
 * @module fc/gimbal/mount-limits
 * @description How far the mount lets each axis turn, in degrees. ArduPilot
 * keeps the limits of every mount. PX4 has them for servos it drives itself; a
 * gimbal on MAVLink keeps its own, which PX4 does not know.
 * @license GPL-3.0-only
 */

import type { FcValues } from "@/components/fc/workbench/page-spec";

export type MountAxis = "roll" | "pitch" | "yaw";

/** `MNT_MODE_OUT`: PX4 moves the servos of the mount. */
const PX4_SERVOS = 0;

export function mountLimits(values: FcValues, axis: MountAxis): { min: number; max: number } | null {
  const name = axis.toUpperCase();
  const px4 = values.get("MNT_MODE_OUT") === PX4_SERVOS;
  const [min, max] = values.has(`MNT1_${name}_MIN`)
    ? [values.get(`MNT1_${name}_MIN`), values.get(`MNT1_${name}_MAX`)]
    : px4 && axis === "pitch"
      ? [values.get("MNT_MIN_PITCH"), values.get("MNT_MAX_PITCH")]
      : [];
  if (min !== undefined && max !== undefined) return max > min ? { min, max } : null;
  const range = px4 ? values.get(`MNT_RANGE_${name}`) : undefined;
  return range ? { min: -range / 2, max: range / 2 } : null;
}
