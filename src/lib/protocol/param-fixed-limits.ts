/**
 * Parameters whose valid values are fixed here, whatever the vehicle's
 * metadata says or whether it is loaded. The firmware stores any value for
 * these and applies it, so the GCS is the only guard; every write path
 * (FC panels, Ctrl+S, the Parameters grid, file import) checks here.
 *
 * @module protocol/param-fixed-limits
 * @license GPL-3.0-only
 */

import type { ParamMetadata } from "./param-metadata";
import { formatParamNumber } from "./param-display";
import { validateFlowOrientYaw } from "@/lib/sensors/flow-orient-yaw";

const FIXED: Record<string, (value: number) => boolean> = {
  // Centidegrees, -17999..18000 in steps of 10; a wrong value inverts the
  // optical flow feedback.
  FLOW_ORIENT_YAW: (value) => validateFlowOrientYaw(value).valid,
};

/** True when `value` must never be written to `name`. */
export function isParamValueRefused(name: string, value: number): boolean {
  const check = FIXED[name];
  return check !== undefined && !check(value);
}

/** Why `value` may not be written, naming the parameter and its range, or null. */
export function describeRefusal(name: string, value: number, meta: ParamMetadata | undefined): string | null {
  if (!isValueOutOfRange(value, meta, name)) return null;
  const shown = formatParamNumber(value);
  if (isParamValueRefused(name, value) || !meta?.range) return `${name} = ${shown} is not a valid value`;
  const units = meta.units ? ` ${meta.units}` : "";
  return `${name} = ${shown} is outside ${meta.range.min} to ${meta.range.max}${units}`;
}

/** Outside the documented range, or outside the parameter's fixed limits. */
export function isValueOutOfRange(value: number, meta: ParamMetadata | undefined, name: string): boolean {
  if (isParamValueRefused(name, value)) return true;
  // A documented option is valid wherever the numeric range ends (0 = Disabled
  // below a minimum of 1, for one).
  if (!meta?.range || meta.values?.has(value)) return false;
  return value < meta.range.min || value > meta.range.max;
}
