/**
 * @module fc/param-judgement
 * @description Whether staged values may be saved, in the words of whatever
 * surface staged them. Pages, the parameter grid, a file and a restore all ask
 * here, so the same value gets the same answer everywhere.
 * @license GPL-3.0-only
 */

import { formatParamNumber } from "@/lib/protocol/param-display";
import { paramRangeWarning, paramRefusal, type ParamLimits, type ParamRefusal } from "@/lib/protocol/param-fixed-limits";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { DroneProtocol } from "@/lib/protocol/types";
import { listedParamType } from "@/stores/param-list-cache";
import type { OutOfRangeValue } from "@/stores/param-save-question-store";
import { documentedParam } from "./documented-param";

/** Translates a key of `panelCommit.limits`. */
export type LimitText = (key: string, values?: Record<string, string>) => string;

/** How a surface writes a parameter: what it calls it, and a stored value as shown there. */
export interface ParamWords {
  label: string;
  show: (value: number) => string;
}

/** What decides about a parameter's values on the vehicle behind `protocol`. */
export function limitsOf(protocol: DroneProtocol | null, metadata: ReadonlyMap<string, ParamMetadata>, name: string): ParamLimits {
  return {
    meta: documentedParam(metadata, name),
    type: listedParamType(protocol, name),
    firmware: protocol?.getVehicleInfo?.()?.firmwareType,
  };
}

/** A parameter by its own name, a value as its number with the unit. */
export function plainWords(name: string, meta: ParamMetadata | undefined): ParamWords {
  return { label: name, show: (value) => [formatParamNumber(value), meta?.units].filter(Boolean).join(" ") };
}

export function refusalText(refusal: ParamRefusal, show: ParamWords["show"], t: LimitText): string {
  return refusal.kind === "bounds" ? t("bounds", { min: show(refusal.min), max: show(refusal.max) }) : t(refusal.kind);
}

export interface Judgement {
  /** One sentence per value that must not be written. */
  refusals: string[];
  /** What to ask about before the rest is. */
  outOfRange: OutOfRangeValue[];
}

/** Judge values about to be written, by the vehicle's names and in its units. */
export function judgeValues(
  values: Iterable<readonly [name: string, value: number]>,
  limits: (name: string) => ParamLimits,
  t: LimitText,
  words: (name: string) => ParamWords = (name) => plainWords(name, limits(name).meta),
): Judgement {
  const refusals: string[] = [];
  const outOfRange: OutOfRangeValue[] = [];
  for (const [name, value] of values) {
    const known = limits(name);
    const refusal = paramRefusal(name, value, known);
    const range = paramRangeWarning(name, value, known);
    if (!refusal && !range) continue;
    const { label, show } = words(name);
    if (refusal) refusals.push(t("refused", { label, value: show(value), reason: refusalText(refusal, show, t) }));
    else if (range) outOfRange.push({ name, label, value: show(value), min: show(range.min), max: show(range.max) });
  }
  return { refusals, outOfRange };
}
