/**
 * @module plugins/parameters/parse
 * @description Parse the `gcs.contributes.parameters[]` block of a plugin
 * manifest into validated `PluginParameter` rows. Forward-compatible: an entry
 * with a malformed schema, an unknown binding, or a missing key is dropped
 * and reported, never throws — matching the parse-drop discipline of
 * `manifest-parse.ts`.
 *
 * @license GPL-3.0-only
 */

import { isObject, num, str } from "@/lib/plugins/manifest/manifest-values";
import { readScalar, readUi } from "./parse-ui";
import { warnProblem, type ReportProblem } from "./problems";
import {
  type PluginParameter,
  type ParameterSchema,
  type ParameterUi,
  type ParameterBinding,
  validateParameterSchema,
  validateValue,
  PARAMETER_BINDINGS,
} from "./schema";
import type { SettingValue } from "./settings";

/** A parsed, validated parameter contribution. Structurally a
 * `PluginParameter`; named distinctly to mirror `ParsedSkillContribution` /
 * `ParsedSlotContribution`. */
export type ParsedParameterContribution = PluginParameter;

/** Narrow a raw object to a `ParameterSchema`, copying only known keywords. */
function readSchema(raw: unknown): ParameterSchema | null {
  if (!isObject(raw)) return null;
  const type = str(raw.type);
  if (
    type !== "number" &&
    type !== "integer" &&
    type !== "boolean" &&
    type !== "string"
  ) {
    return null;
  }
  const schema: ParameterSchema = { type };
  const minimum = num(raw.minimum);
  const maximum = num(raw.maximum);
  const step = num(raw.step);
  if (minimum !== undefined) schema.minimum = minimum;
  if (maximum !== undefined) schema.maximum = maximum;
  if (step !== undefined) schema.step = step;
  if (Array.isArray(raw.enum)) {
    const vals = raw.enum.map(readScalar).filter((v): v is SettingValue => v !== undefined);
    if (vals.length > 0) schema.enum = vals;
  }
  const pattern = str(raw.pattern);
  if (pattern !== undefined) schema.pattern = pattern;
  const fallback = readScalar(raw.default);
  if (fallback !== undefined) schema.default = fallback;
  return schema;
}

/** The `camera-selector` control has no `schema`: it stores a camera id from
 * the node's roster (or "auto") in the plugin's own config, which is where the
 * plugin reads it. Its label, purpose and default sit beside it. */
function cameraSelector(entry: Record<string, unknown>, key: string, report: ReportProblem): PluginParameter {
  const ui: ParameterUi = { ...readUi(entry.ui, key, report), widget: "camera" };
  const label = str(entry.label);
  if (label !== undefined) ui.label = label;
  const purpose = str(entry.purpose);
  if (purpose !== undefined) ui.purpose = purpose;
  return { key, schema: { type: "string", default: str(entry.default) ?? "auto" }, binding: "plugin.config", ui };
}

/**
 * Parse `gcs.contributes.parameters[]`. Each entry must have a string `key`
 * and a well-formed `schema`; an unknown `binding` is coerced to the default
 * (`plugin.config`) and reported. Invalid entries are dropped and reported.
 * Returns undefined when no valid entry is found.
 */
export function parseParameterContributions(
  v: unknown,
  report: ReportProblem = warnProblem,
): ParsedParameterContribution[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = new Map<string, ParsedParameterContribution>();
  for (const [index, entry] of v.entries()) {
    if (!isObject(entry)) continue;
    const key = str(entry.key);
    if (!key) {
      report({ code: "parameterKey", at: `parameters[${index}]` });
      continue;
    }
    if (out.has(key)) {
      report({ code: "duplicateKey", at: key });
      continue;
    }
    if (str(entry.control) === "camera-selector") {
      out.set(key, cameraSelector(entry, key, report));
      continue;
    }
    const schema = readSchema(entry.schema);
    const check = schema ? validateParameterSchema(schema) : null;
    if (!schema || !check?.ok) {
      report({ code: "schema", at: key, detail: check?.error });
      continue;
    }
    let binding: ParameterBinding = "plugin.config";
    const rawBinding = str(entry.binding);
    if (rawBinding !== undefined) {
      if (PARAMETER_BINDINGS.has(rawBinding)) binding = rawBinding as ParameterBinding;
      else report({ code: "binding", at: key, detail: rawBinding });
    }
    const row: ParsedParameterContribution = { key, schema, binding };
    const ui = readUi(entry.ui, key, report);
    // An option the schema refuses could be picked but never saved.
    const options = ui?.options?.filter((o) => {
      const { ok } = validateValue(schema, o.value);
      if (!ok) report({ code: "option", at: key, detail: String(o.value) });
      return ok;
    });
    if (ui) row.ui = options ? { ...ui, options } : ui;
    out.set(key, row);
  }
  return out.size > 0 ? [...out.values()] : undefined;
}
