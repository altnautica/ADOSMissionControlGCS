"use client";

/**
 * @module fc/workbench/use-page-fields
 * @description Gives each field of a page its label, unit, options and
 * number format, from the page's spec first and the vehicle's metadata after.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { useParamEnums } from "../shared/use-param-enums";
import { formatParamDisplayValue, formatParamNumber, optionLabel } from "@/lib/protocol/param-display";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { FcFieldKind, FcFieldSpec } from "./page-spec";
import { shownUnit, withoutUnit } from "./field-units";
import { fieldKind } from "./resolve-page";

export interface PageField {
  param: string;
  label: string;
  kind: FcFieldKind;
  unit: string | undefined;
  /** Shown value per stored value. */
  scale: number;
  step: number | undefined;
  meta: ParamMetadata | undefined;
  values: ReadonlyMap<number, string> | undefined;
  bitmask: ReadonlyMap<number, string> | undefined;
  /** Folded away until asked for. */
  advanced?: boolean;
  /** What a toggle writes when on, where that is not 1. */
  onValue?: number;
  /** What is wrong with it beside the page's other values. */
  problem?: string;
  /** A stored value in shown units. */
  shown: (value: number) => number;
  /** A stored value as text: an option's name, the bits set, or a number with its unit. */
  format: (value: number) => string;
}

/** Words with one capital that are names, units or symbols wherever they stand. */
const NAMES = new Set(["Kalman", "Euler", "Ackerman", "Ackermann", "Rockblock", "Hz", "Kv"]);

/** "Throttle Failsafe Enable" as "Throttle failsafe enable". A word written its own way stays: GPS, PX4, DShot, rcS. */
export function sentenceCase(text: string): string {
  let first = true;
  return text.replace(/[^\s/()-]+/g, (word) => {
    const own = word.length === 1 || NAMES.has(word) || /\d/.test(word) || /[A-Z]/.test(word.slice(1));
    const now = own && !(first && word.length === 1) ? word : first ? word.charAt(0).toUpperCase() + word.slice(1) : word.charAt(0).toLowerCase() + word.slice(1);
    first = false;
    return now;
  });
}

/** A metadata name as a label: in sentence case, without the unit the field shows anyway and without how it is stored: "Altitude noise (m)", "Failsafe options bitmask". */
export function documentedName(meta: ParamMetadata | undefined): string | undefined {
  if (!meta?.humanName) return undefined;
  const unit = meta.units && ` (${meta.units})`;
  return sentenceCase(unit && meta.humanName.endsWith(unit) ? meta.humanName.slice(0, -unit.length) : meta.humanName);
}

/** "failsafe_off_delay" reads as "Failsafe off delay" when nothing names it better. */
export function readableName(param: string): string {
  if (param !== param.toLowerCase()) return param;
  const words = param.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function usePageFields(metadata: ReadonlyMap<string, ParamMetadata>): (spec: FcFieldSpec, value: number | undefined) => PageField {
  const t = useTranslations("fcFields");
  const tWorkbench = useTranslations("fcWorkbench");
  const tParam = useTranslations("fcParams");
  const { enumValues, bitmaskBits } = useParamEnums(metadata);
  return useCallback((spec, value) => {
    const { param, step, options, valueLabels, onValue } = spec;
    const meta = metadata.get(param);
    const documented = enumValues(param);
    // The page's own names come first, as its labels do.
    const all = valueLabels
      ? new Map([...documented, ...Object.entries(valueLabels).map(([code, key]) => [Number(code), t(key)] as const)])
      : documented;
    const values = options
      ? new Map([...all].filter(([code]) => options.includes(code) || code === value))
      : all;
    const bitmask = bitmaskBits(param);
    const documentedUnit = shownUnit(param, meta);
    const unit = spec.unit ?? documentedUnit.unit;
    const scale = spec.scale ?? (spec.unit === undefined ? documentedUnit.scale : 1);
    const shown = (v: number) => (scale === 1 ? v : Number((v * scale).toPrecision(9)));
    const kind = fieldKind(spec, meta, { values, bitmask }, value);
    return {
      param,
      label: spec.label ? t(spec.label) : (tParam.has(param) ? tParam(param) : documentedName(meta)) || readableName(spec.short ?? param),
      kind,
      unit: kind === "number" || kind === "slider" ? unit : undefined,
      scale,
      step,
      meta,
      values,
      bitmask,
      advanced: spec.advanced ?? meta?.advanced,
      onValue,
      shown,
      format: (v) => {
        if (kind === "bitmask") return formatParamDisplayValue(v, { ...EMPTY_META, bitmask: new Map(bitmask) });
        if (kind === "toggle" && onValue !== undefined && (v === 0 || v === onValue)) return tWorkbench(v === 0 ? "off" : "on");
        if (kind === "enum" || kind === "toggle") return optionLabel(values, v) ?? formatParamNumber(v);
        return [formatParamNumber(shown(v)), unit].filter(Boolean).join(" ");
      },
    };
  }, [t, tWorkbench, tParam, metadata, enumValues, bitmaskBits]);
}

/** A stored value as its number in shown units, also where the field shows names. */
export const shownNumber = ({ shown, unit }: PageField, value: number): string =>
  [formatParamNumber(shown(value)), unit].filter(Boolean).join(" ");

/** The part of each name that tells it from the others: "1" and "2" of RC1_OPTION and RC2_OPTION. */
function distinctParts(names: readonly string[]): string[] {
  const shared = (at: (name: string, i: number) => string | undefined) => {
    let n = 0;
    while (at(names[0], n) !== undefined && names.every((name) => at(name, n) === at(names[0], n))) n += 1;
    // A number is not cut in half: RC1 and RC10 differ by "1" and "10".
    while (n > 0 && /\d/.test(at(names[0], n - 1)!)) n -= 1;
    return n;
  };
  const head = shared((name, i) => name[i]);
  const tail = shared((name, i) => name[name.length - 1 - i]);
  return names.map((name) => name.slice(head, name.length - tail).replaceAll("_", " ").trim());
}

/** Metadata gives every instance of a parameter one name; number the ones that share a card. */
export function withDistinctLabels(fields: readonly PageField[]): PageField[] {
  const same = Map.groupBy(fields, (f) => f.label);
  return fields.map((field) => {
    const twins = same.get(field.label)!;
    if (twins.length === 1) return field;
    const part = distinctParts(twins.map((f) => f.param))[twins.indexOf(field)];
    return part ? { ...field, label: `${field.label} ${part}` } : field;
  });
}

/** Labels for where a row's card is not in sight: "Roll · Feedforward", when more than one card has a "Feedforward". */
export function labelsOffCard(cards: readonly { title: string; fields: readonly PageField[] }[]): Map<string, string> {
  const seen = Map.groupBy(cards.flatMap(({ title, fields }) => fields.map((field) => ({ title, field }))), ({ field }) => field.label);
  return new Map([...seen.values()].flatMap((rows) => {
    const shared = new Set(rows.map(({ title }) => title)).size > 1;
    return rows.map(({ title, field }) => [field.param, shared ? `${title} · ${field.label}` : field.label] as const);
  }));
}

const EMPTY_META: ParamMetadata = { name: "", humanName: "", description: "" };
