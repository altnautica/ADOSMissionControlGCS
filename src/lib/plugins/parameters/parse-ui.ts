/**
 * @module plugins/parameters/parse-ui
 * @description Reads the `ui` block of a declared parameter: widget, words,
 * unit, options and conditions. An unusable part is dropped and reported; the
 * control still renders with what is left.
 * @license GPL-3.0-only
 */

import { isObject, num, str } from "@/lib/plugins/manifest/manifest-values";
import type { ReportProblem } from "./problems";
import { PARAMETER_WIDGETS, type ParameterUi, type ParameterWidget } from "./schema";
import { PALETTE_RAMPS, type SettingCondition, type SettingOption, type SettingValue } from "./settings";

/** Conditions nest groups; a deeper one is a mistake, or an alias to itself. */
const MAX_CONDITION_DEPTH = 6;

export function readScalar(v: unknown): SettingValue | undefined {
  if (typeof v === "string" || typeof v === "boolean") return v;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** The condition `raw` states, or null when any part of it is not understood:
 * a half-read condition would show or hide the wrong thing. */
export function readCondition(raw: unknown, depth = 0): SettingCondition | null {
  if (!isObject(raw) || depth > MAX_CONDITION_DEPTH) return null;
  for (const group of ["all", "any"] as const) {
    const list = raw[group];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length === 0) return null;
    const read = list.map((c) => readCondition(c, depth + 1));
    if (read.includes(null)) return null;
    const conditions = read as SettingCondition[];
    return group === "all" ? { all: conditions } : { any: conditions };
  }
  const key = str(raw.key);
  if (key === undefined) return null;
  const condition: Extract<SettingCondition, { key: string }> = { key };
  for (const test of ["equals", "not"] as const) {
    if (raw[test] === undefined) continue;
    const value = readScalar(raw[test]);
    if (value === undefined) return null;
    condition[test] = value;
  }
  if (raw.in !== undefined) {
    if (!Array.isArray(raw.in)) return null;
    const values = raw.in.map(readScalar);
    if (values.length === 0 || values.includes(undefined)) return null;
    condition.in = values as SettingValue[];
  }
  for (const bound of ["min", "max"] as const) {
    if (raw[bound] === undefined) continue;
    const value = num(raw[bound]);
    if (value === undefined) return null;
    condition[bound] = value;
  }
  return Object.keys(condition).length > 1 ? condition : null;
}

/** Every parameter key a condition reads. */
export function conditionKeys(condition: SettingCondition): string[] {
  if ("all" in condition) return condition.all.flatMap(conditionKeys);
  if ("any" in condition) return condition.any.flatMap(conditionKeys);
  return [condition.key];
}

function readOptions(raw: unknown[], key: string, report: ReportProblem): SettingOption[] {
  const options: SettingOption[] = [];
  for (const entry of raw) {
    const value = isObject(entry) ? readScalar(entry.value) : undefined;
    const label = isObject(entry) ? str(entry.label) : undefined;
    if (!isObject(entry) || value === undefined || label === undefined || options.some((o) => o.value === value)) {
      report({ code: "option", at: key, detail: value === undefined ? undefined : String(value) });
      continue;
    }
    const option: SettingOption = { value, label };
    const description = str(entry.description);
    const icon = str(entry.icon);
    const ramp = str(entry.ramp);
    if (description !== undefined) option.description = description;
    if (icon !== undefined) option.icon = icon;
    if (ramp !== undefined) {
      if ((PALETTE_RAMPS as readonly string[]).includes(ramp)) option.ramp = ramp;
      else report({ code: "option", at: key, detail: ramp });
    }
    options.push(option);
  }
  return options;
}

/** Bit names; the first entry wins for a repeated bit. */
function readBits(raw: unknown[]): { bit: number; label: string }[] {
  const bits = new Map<number, string>();
  for (const entry of raw) {
    if (!isObject(entry)) continue;
    const bit = num(entry.bit);
    const label = str(entry.label);
    if (bit === undefined || !Number.isInteger(bit) || bit < 0 || label === undefined || bits.has(bit)) continue;
    bits.set(bit, label);
  }
  return [...bits].map(([bit, label]) => ({ bit, label }));
}

const WORDS = ["label", "group", "help", "unit", "unset", "disabled_reason", "confirm", "task", "purpose"] as const;

export function readUi(raw: unknown, key: string, report: ReportProblem): ParameterUi | undefined {
  if (!isObject(raw)) return undefined;
  const ui: ParameterUi = {};
  const widget = str(raw.widget);
  if (widget !== undefined) {
    if (PARAMETER_WIDGETS.has(widget)) ui.widget = widget as ParameterWidget;
    else report({ code: "widget", at: key, detail: widget });
  }
  for (const field of WORDS) {
    const text = str(raw[field]);
    if (text !== undefined) ui[field] = text;
  }
  const order = num(raw.order);
  if (order !== undefined) ui.order = order;
  if (raw.apply === "live" || raw.apply === "save") ui.apply = raw.apply;
  for (const field of ["visible_if", "enabled_if"] as const) {
    if (raw[field] === undefined) continue;
    const condition = readCondition(raw[field]);
    if (condition) ui[field] = condition;
    else report({ code: "condition", at: key, detail: field });
  }
  if (raw.order_with !== undefined) {
    const pair = isObject(raw.order_with) ? raw.order_with : {};
    const below = str(pair.below);
    const above = str(pair.above);
    if (below !== undefined) ui.order_with = { below };
    else if (above !== undefined) ui.order_with = { above };
    else report({ code: "orderWith", at: key });
  }
  if (Array.isArray(raw.options)) {
    const options = readOptions(raw.options, key, report);
    if (options.length > 0) ui.options = options;
  }
  if (Array.isArray(raw.bits)) {
    const bits = readBits(raw.bits);
    if (bits.length > 0) ui.bits = bits;
  }
  return Object.keys(ui).length > 0 ? ui : undefined;
}
