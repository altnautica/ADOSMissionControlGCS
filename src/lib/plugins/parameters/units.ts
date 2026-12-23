/**
 * @module plugins/parameters/units
 * @description How a setting's number is shown. The stored value keeps the
 * manifest's unit; a value in metres or metres per second is shown, and typed,
 * in the operator's unit system.
 * @license GPL-3.0-only
 */

import { measure, type MeasureKind } from "@/lib/units/format";
import type { UnitSystem } from "@/stores/settings-store-types";

export interface UnitView {
  /** Unit as written beside the number, absent when the setting has none. */
  unit?: string;
  /** The stored value as the operator reads it, without its unit. */
  text: (stored: number) => string;
  /** The stored value for a number the operator typed. */
  stored: (typed: number) => number;
}

/** Manifest spellings of a unit, as shown. */
const SHOWN_UNIT: Readonly<Record<string, string>> = { deg: "°", dps: "°/s", "deg/s": "°/s", mps: "m/s", degC: "°C" };
const CONVERTED: Readonly<Record<string, MeasureKind>> = { m: "altitude", "m/s": "speed" };

/** Drops the noise of binary fractions, not digits the vehicle holds. */
const clean = (n: number): string => String(Number(n.toPrecision(12)));

export function unitView(declared: string | undefined, system: UnitSystem): UnitView {
  const unit = declared === undefined ? undefined : (SHOWN_UNIT[declared] ?? declared);
  const kind = unit === undefined ? undefined : CONVERTED[unit];
  if (system === "metric" || !kind) return { unit, text: clean, stored: (typed) => typed };
  const one = measure(kind, 1, system);
  return {
    unit: one.unit,
    text: (value) => String(Number((value * one.value).toFixed(1))),
    stored: (typed) => typed / one.value,
  };
}

/** A value with its unit, for sentences and drawings: "6 m", "45°". */
export function withUnit(view: UnitView, stored: number): string {
  if (!view.unit) return view.text(stored);
  return /^[°%×]/.test(view.unit) ? `${view.text(stored)}${view.unit}` : `${view.text(stored)} ${view.unit}`;
}
