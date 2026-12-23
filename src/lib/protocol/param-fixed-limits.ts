/**
 * What a parameter may be set to. Two answers, and nothing else decides either:
 *
 * - A refusal: the vehicle cannot hold the value, or it would act on it
 *   wrongly without a word. It is never written.
 * - A range warning: the value is outside the range the documentation gives.
 *   The vehicle takes it, and some of its own defaults are outside too, so the
 *   operator is asked and may go on.
 *
 * Betaflight and iNav check the range themselves and keep their own value, so
 * there a value outside it is refused here, before it is sent.
 *
 * @module protocol/param-fixed-limits
 * @license GPL-3.0-only
 */

import type { ParamMetadata, ParamValueType } from "./param-metadata";
import { optionCode } from "./param-display";
import { MAV_PARAM_TYPE } from "./param-value-codec";
import type { FirmwareType } from "./types";
import { validateFlowOrientYaw } from "@/lib/sensors/flow-orient-yaw";

export interface ValueRange {
  min: number;
  max: number;
}

export type ParamRefusal =
  /** Never valid for this parameter. */
  | { kind: "invalid" }
  /** A fraction for a parameter that stores whole numbers. */
  | { kind: "whole" }
  /** Beyond what its storage type holds, or what its firmware takes. */
  | ({ kind: "bounds" } & ValueRange);

/** What is known about a parameter on one vehicle. */
export interface ParamLimits {
  meta?: ParamMetadata;
  /** MAV_PARAM_TYPE the vehicle reported it with. */
  type?: number;
  firmware?: FirmwareType | null;
}

const FIXED: Record<string, (value: number) => boolean> = {
  // Centidegrees, -17999..18000 in steps of 10; a wrong value inverts the
  // optical flow feedback.
  FLOW_ORIENT_YAW: (value) => validateFlowOrientYaw(value).valid,
};

const INTEGER_BOUNDS: Readonly<Record<number, ValueRange>> = {
  [MAV_PARAM_TYPE.UINT8]: { min: 0, max: 0xff },
  [MAV_PARAM_TYPE.INT8]: { min: -0x80, max: 0x7f },
  [MAV_PARAM_TYPE.UINT16]: { min: 0, max: 0xffff },
  [MAV_PARAM_TYPE.INT16]: { min: -0x8000, max: 0x7fff },
  [MAV_PARAM_TYPE.UINT32]: { min: 0, max: 0xffffffff },
  [MAV_PARAM_TYPE.INT32]: { min: -0x80000000, max: 0x7fffffff },
};

const DOCUMENTED_TYPE: Partial<Record<ParamValueType, number>> = {
  uint8: MAV_PARAM_TYPE.UINT8, bool: MAV_PARAM_TYPE.UINT8, int8: MAV_PARAM_TYPE.INT8,
  uint16: MAV_PARAM_TYPE.UINT16, int16: MAV_PARAM_TYPE.INT16,
  uint32: MAV_PARAM_TYPE.UINT32, int32: MAV_PARAM_TYPE.INT32,
};

/** The whole numbers its storage holds; undefined for a float or an unknown type. The vehicle's word comes before the documentation's. */
function integerBounds({ type, meta }: ParamLimits): ValueRange | undefined {
  return INTEGER_BOUNDS[type ?? DOCUMENTED_TYPE[meta?.valueType ?? "float"] ?? 0];
}

/** Whether the vehicle stores the parameter as a whole number. */
export function isIntegerParam(limits: ParamLimits): boolean {
  return integerBounds(limits) !== undefined;
}

/** The set bits as the signed number a signed type stores them as: bit 31 of an INT32 makes it negative. */
export function storedBits(bits: number, limits: ParamLimits): number {
  const { min, max } = integerBounds(limits) ?? {};
  return min !== undefined && max !== undefined && min < 0 && bits > max && bits <= max - min ? bits + 2 * min : bits;
}

/** The documented range, when the value is outside it as the vehicle would store it. A documented option is inside wherever the range ends (0 = Disabled below a minimum of 1). */
function outsideRange(value: number, meta: ParamMetadata | undefined): ValueRange | null {
  const range = meta?.range;
  if (!range || (meta?.values && optionCode(meta.values, value) !== undefined)) return null;
  const below = value < range.min && Math.fround(value) < Math.fround(range.min);
  const above = value > range.max && Math.fround(value) > Math.fround(range.max);
  return below || above ? range : null;
}

const checksItsRange = (firmware: ParamLimits["firmware"]) => firmware === "betaflight" || firmware === "inav";

/** Why `value` must never be written to `name`, or null. */
export function paramRefusal(name: string, value: number, limits: ParamLimits = {}): ParamRefusal | null {
  const fixed = FIXED[name];
  if (!Number.isFinite(value) || (fixed && !fixed(value))) return { kind: "invalid" };
  const bounds = integerBounds(limits);
  if (bounds && !Number.isInteger(value)) return { kind: "whole" };
  if (bounds && (value < bounds.min || value > bounds.max)) return { kind: "bounds", ...bounds };
  const range = checksItsRange(limits.firmware) ? outsideRange(value, limits.meta) : null;
  return range && { kind: "bounds", min: range.min, max: range.max };
}

/** The documented range a value the vehicle would take is outside of, or null. */
export function paramRangeWarning(name: string, value: number, limits: ParamLimits): ValueRange | null {
  return paramRefusal(name, value, limits) ? null : outsideRange(value, limits.meta);
}
