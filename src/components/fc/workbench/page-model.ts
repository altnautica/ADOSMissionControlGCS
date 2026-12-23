/**
 * @module fc/workbench/page-model
 * @description What a page needs from the values behind it, whatever holds
 * them: MAVLink or MSP parameters, or iNav's named settings. Every name is the
 * current one and every value is in its current unit; the backing translates
 * for a vehicle on an older release.
 * @license GPL-3.0-only
 */

import { paramRangeWarning, paramRefusal, type ParamLimits } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { FcValues, SettledValue } from "./page-spec";

/** What is wrong with an edited value, with limits in the units of the page. */
export type ValueJudgement =
  /** It is never written. */
  | { refused: true; kind: "invalid" | "whole" }
  | { refused: true; kind: "bounds"; min: number; max: number }
  /** Outside the documented range: written after the operator agreed. */
  | { refused: false; kind: "outside"; min: number; max: number };

export interface PageModel {
  values: FcValues;
  metadata: ReadonlyMap<string, ParamMetadata>;
  dirty: ReadonlySet<string>;
  set: (param: string, value: number) => void;
  /** The value on the vehicle, before any edit here. */
  previous: (param: string) => number | undefined;
  /** The parameter is one of this page's and the vehicle gave no value for it. */
  isUnread: (param: string) => boolean;
  /** The vehicle stores whole numbers only. */
  isInteger: (param: string) => boolean;
  /** What is wrong with the value of an edited parameter; null for one as the vehicle has it. */
  judge: (param: string) => ValueJudgement | null;
  /** Set bits as the number the vehicle's type stores them as. */
  storedBits: (param: string, bits: number) => number;
  /** Set where the vehicle holds something else than the last save asked for. */
  settledAt: (param: string) => SettledValue | undefined;
  loading: boolean;
  hasLoaded: boolean;
  /** Why the last read did not finish. */
  error: string | null;
  refresh: () => void;
  save: () => void;
  saving: boolean;
  discard: () => void;
}

/** Judge a stored value; `perCurrent` turns the vehicle's units into the page's. */
export function judgeValue(name: string, value: number, limits: ParamLimits, perCurrent = 1): ValueJudgement | null {
  const refusal = paramRefusal(name, value, limits);
  if (refusal?.kind === "bounds") return { refused: true, kind: "bounds", min: refusal.min / perCurrent, max: refusal.max / perCurrent };
  if (refusal) return { refused: true, kind: refusal.kind };
  const range = paramRangeWarning(name, value, limits);
  return range && { refused: false, kind: "outside", min: range.min / perCurrent, max: range.max / perCurrent };
}
