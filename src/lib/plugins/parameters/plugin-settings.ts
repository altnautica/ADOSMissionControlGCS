/**
 * @module plugins/parameters/plugin-settings
 * @description A plugin's settings as its manifest declares them: one list of
 * parameters, and the sections that lay them out. A parameter declared inside
 * a section joins the list under that section; `ui.group` names a section by
 * its id. Every reference between the two is checked here, so what renders
 * never points at a setting that does not exist.
 * @license GPL-3.0-only
 */

import { readProfileList } from "@/lib/plugins/contributions/parse";
import { isObject, num, str } from "@/lib/plugins/manifest/manifest-values";
import type { PairedNodeProfile } from "@/lib/plugins/types";
import { parseParameterContributions } from "./parse";
import { conditionKeys, readScalar } from "./parse-ui";
import { readVisual } from "./parse-visual";
import { warnProblem, type ReportProblem } from "./problems";
import { resolveBinding, validateValue, type ParameterUi, type PluginParameter } from "./schema";
import type { SettingsPreset, SettingsVisual, SettingValue } from "./settings";

/** One `gcs.contributes.settings[]` section, without its parameters. */
export interface SettingsSection {
  id: string;
  /** i18n key or literal. */
  title?: string;
  description?: string;
  icon?: string;
  /** Sort hint among sections. */
  order?: number;
  collapsed?: boolean;
  /** Id of the plugin's own Agent page this section is drawn under. */
  page?: string;
  /** The kinds of node it applies to; absent, every one. */
  profile?: PairedNodeProfile[];
  visual?: SettingsVisual;
  presets?: readonly SettingsPreset[];
}

/** A section with the parameters it holds, in display order. */
export interface PanelSection extends SettingsSection {
  parameters: readonly PluginParameter[];
}

export interface PluginSettings {
  parameters: PluginParameter[];
  sections: SettingsSection[];
}

const DEFAULT_ORDER = 100;

/** Drop the parts of a `ui` block that name a parameter nobody declared. */
function pruneUi(param: PluginParameter, has: (key: string) => boolean, report: ReportProblem): PluginParameter {
  if (!param.ui) return param;
  const ui: ParameterUi = { ...param.ui };
  const missing = (key: string): boolean => {
    if (has(key)) return false;
    report({ code: "missingKey", at: param.key, detail: key });
    return true;
  };
  if (ui.visible_if && conditionKeys(ui.visible_if).some(missing)) delete ui.visible_if;
  if (ui.enabled_if && conditionKeys(ui.enabled_if).some(missing)) delete ui.enabled_if;
  if (ui.order_with && missing("below" in ui.order_with ? ui.order_with.below : ui.order_with.above)) delete ui.order_with;
  return { ...param, ui };
}

function readPresets(
  raw: unknown,
  at: string,
  byKey: ReadonlyMap<string, PluginParameter>,
  report: ReportProblem,
): SettingsPreset[] {
  const presets: SettingsPreset[] = [];
  for (const entry of Array.isArray(raw) ? raw : []) {
    const id = isObject(entry) ? str(entry.id) : undefined;
    if (!isObject(entry) || id === undefined || presets.some((p) => p.id === id)) {
      report({ code: "preset", at, detail: id });
      continue;
    }
    const values: Record<string, SettingValue> = {};
    for (const [key, rawValue] of Object.entries(isObject(entry.values) ? entry.values : {})) {
      const param = byKey.get(key);
      const value = readScalar(rawValue);
      if (!param) report({ code: "missingKey", at, detail: key });
      else if (value === undefined || resolveBinding(param) !== "plugin.config" || !validateValue(param.schema, value).ok) {
        report({ code: "preset", at, detail: `${id}.${key}` });
      } else values[key] = value;
    }
    if (Object.keys(values).length > 0) presets.push({ id, label: str(entry.label) ?? id, values });
  }
  return presets;
}

function readSection(
  entry: Record<string, unknown>,
  id: string,
  byKey: ReadonlyMap<string, PluginParameter>,
  report: ReportProblem,
): SettingsSection {
  const section: SettingsSection = { id };
  for (const field of ["title", "description", "icon", "page"] as const) {
    const text = str(entry[field]);
    if (text !== undefined) section[field] = text;
  }
  const order = num(entry.order);
  if (order !== undefined) section.order = order;
  if (entry.collapsed === true) section.collapsed = true;
  const profile = readProfileList(entry.profile);
  if (profile) section.profile = profile;
  const visual = readVisual(entry.visual, { at: id, has: (key) => byKey.has(key), report });
  if (visual) section.visual = visual;
  const presets = readPresets(entry.presets, id, byKey, report);
  if (presets.length > 0) section.presets = presets;
  return section;
}

/** Read `parameters[]` and `settings[]` of a `gcs.contributes` block. */
export function parsePluginSettings(contributes: unknown, report: ReportProblem = warnProblem): PluginSettings {
  const block = isObject(contributes) ? contributes : {};
  const entries = new Map<string, Record<string, unknown>>();
  for (const [index, entry] of (Array.isArray(block.settings) ? block.settings : []).entries()) {
    if (!isObject(entry)) continue;
    const id = str(entry.id) ?? str(entry.key);
    if (!id) report({ code: "sectionId", at: `settings[${index}]` });
    else if (entries.has(id)) report({ code: "duplicateSection", at: id });
    else entries.set(id, entry);
  }

  // One list of keys: the flat declarations first, so they win.
  const declared: unknown[] = Array.isArray(block.parameters) ? [...block.parameters] : [];
  for (const [id, entry] of entries) {
    for (const param of Array.isArray(entry.parameters) ? entry.parameters : []) {
      declared.push(isObject(param) ? { ...param, ui: { ...(isObject(param.ui) ? param.ui : {}), group: id } } : param);
    }
  }
  const parsed = parseParameterContributions(declared, report) ?? [];
  const byKey = new Map(parsed.map((p) => [p.key, p]));
  return {
    parameters: parsed.map((p) => pruneUi(p, (key) => byKey.has(key), report)),
    sections: [...entries].map(([id, entry]) => readSection(entry, id, byKey, report)),
  };
}

/**
 * The settings that apply on a node of `profile` (unknown: all of them), or
 * only those drawn under the plugin's Agent page `page`. A parameter goes with
 * its section.
 */
export function narrowSettings(
  { parameters, sections }: PluginSettings,
  { profile, page }: { profile?: PairedNodeProfile | null; page?: string },
): PluginSettings {
  const left = new Set(
    sections
      .filter((s) => (profile && s.profile && !s.profile.includes(profile)) || (page !== undefined && s.page !== page))
      .map((s) => s.id),
  );
  if (left.size === 0) return { parameters, sections };
  return {
    parameters: parameters.filter((p) => !left.has(p.ui?.group ?? "")),
    sections: sections.filter((s) => !left.has(s.id)),
  };
}

/**
 * The sections to draw, in order, each with its parameters in order. A group
 * that names no section gets one of its own, titled by the group's words, and
 * parameters without a group sit in an untitled one.
 */
export function layoutSettings(
  parameters: readonly PluginParameter[],
  sections: readonly SettingsSection[],
): PanelSection[] {
  const panels = new Map<string, SettingsSection & { parameters: PluginParameter[] }>(
    sections.map((s) => [s.id, { ...s, parameters: [] }]),
  );
  for (const param of parameters) {
    const group = param.ui?.group ?? "";
    let panel = panels.get(group);
    if (!panel) {
      panel = { id: group, ...(group ? { title: group } : {}), parameters: [] };
      panels.set(group, panel);
    }
    panel.parameters.push(param);
  }
  return [...panels.values()]
    .filter((s) => s.parameters.length > 0)
    .map((s) => ({
      ...s,
      parameters: s.parameters.sort((a, b) => (a.ui?.order ?? Infinity) - (b.ui?.order ?? Infinity) || 0),
    }))
    .sort((a, b) => (a.order ?? DEFAULT_ORDER) - (b.order ?? DEFAULT_ORDER));
}
