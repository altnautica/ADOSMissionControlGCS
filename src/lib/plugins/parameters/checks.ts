/**
 * @module plugins/parameters/checks
 * @description What an author should fix that the panel can work around: a
 * string the locale file lacks, a group no section describes, a setting that
 * cannot say what applies while it is not set. Run by the preview page; a
 * live panel does not need it.
 * @license GPL-3.0-only
 */

import type { PluginLocaleBundle } from "@/lib/plugins/plugin-locale";
import type { PluginSettings } from "./plugin-settings";
import type { ReportProblem } from "./problems";
import { defaultFor, resolveBinding } from "./schema";
import { isStringKey } from "./words";

/** Every manifest string of the settings, with enum words by their key. */
function* declaredStrings({ parameters, sections }: PluginSettings): Generator<string | undefined> {
  for (const s of sections) {
    yield s.title;
    yield s.description;
    for (const preset of s.presets ?? []) yield preset.label;
    if (s.visual?.kind === "steps") for (const step of s.visual.steps) yield step.label;
    if (s.visual?.kind === "diagram") {
      yield s.visual.label;
      for (const shape of s.visual.shapes) if (shape.shape === "text") yield shape.text;
    }
  }
  for (const p of parameters) {
    yield p.ui?.label;
    yield p.ui?.help;
    yield p.ui?.unset;
    yield p.ui?.disabled_reason;
    yield p.ui?.confirm;
    for (const bit of p.ui?.bits ?? []) yield bit.label;
    for (const option of p.ui?.options ?? []) {
      yield option.label;
      yield option.description;
    }
    for (const value of p.schema.enum ?? []) {
      if (typeof value === "string" && !p.ui?.options?.some((o) => o.value === value)) yield `${p.key}.${value}`;
    }
  }
}

export function checkSettings(settings: PluginSettings, strings: PluginLocaleBundle, report: ReportProblem): void {
  const missing = new Set<string>();
  for (const text of declaredStrings(settings)) {
    if (text && isStringKey(text) && !Object.hasOwn(strings, text)) missing.add(text);
  }
  for (const key of missing) report({ code: "text", at: key });

  const ids = new Set(settings.sections.map((s) => s.id));
  const groups = new Set(settings.parameters.map((p) => p.ui?.group).filter((g): g is string => !!g && !ids.has(g)));
  for (const group of groups) report({ code: "group", at: group });

  for (const p of settings.parameters) {
    if (resolveBinding(p) === "plugin.config" && defaultFor(p.schema) === undefined && !p.ui?.unset) {
      report({ code: "noDefault", at: p.key });
    }
  }
}
