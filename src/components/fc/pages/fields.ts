/**
 * @module fc/pages/fields
 * @description Shorthand for the field lists of the page specs.
 * @license GPL-3.0-only
 */

import type { FcFieldSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";

export const fields = (...params: string[]): FcFieldSpec[] => params.map((param) => ({ param }));

/** Fields with a name of their own: parameter to `fcFields.*` key. */
export const labelled = (names: Readonly<Record<string, string>>, spec?: Omit<FcFieldSpec, "param" | "label">): FcFieldSpec[] =>
  Object.entries(names).map(([param, label]) => ({ param, label, ...spec }));

/** Turning the nose into the wind while hovering: the same settings on a copter and a quadplane. */
export const weathervane = (prefix: string): FcFieldSpec[] => labelled(Object.fromEntries(([
  ["ENABLE", "windTurnsTo"], ["GAIN", "windStrength"], ["ANG_MIN", "windLeanPast"], ["HGT_MIN", "windAbove"], ["SPD_MAX", "windBelowSpeed"],
  ["VELZ_MAX", "windBelowClimb"], ["TAKEOFF", "windAtTakeoff"], ["LAND", "windAtLanding"], ["OPTIONS", "options"],
] as const).map(([stem, label]) => [`${prefix}_${stem}`, label])));

/** Fields only some of the page's vehicles have. */
export const on = (vehicleClasses: VehicleClass[], ...params: string[]): FcFieldSpec[] =>
  params.map((param) => ({ param, vehicleClasses }));

/** The numbered families of a table: every name of row `from`, then the next. */
export const numbered = (from: number, to: number, names: (n: number) => readonly (string | FcFieldSpec)[]): FcFieldSpec[] =>
  Array.from({ length: to - from + 1 }, (_, i) => names(from + i)).flat()
    .map((field) => (typeof field === "string" ? { param: field } : field));
