/**
 * @module plugins/parameters/preview
 * @description Reads the two files an extension's settings come from, a
 * manifest and an English locale file, without installing anything: the
 * settings a drone would show, and everything an author should fix.
 * @license GPL-3.0-only
 */

import YAML from "yaml";

import { isObject } from "@/lib/plugins/manifest/manifest-values";
import type { PluginLocaleBundle } from "@/lib/plugins/plugin-locale";
import { checkSettings } from "./checks";
import { parsePluginSettings, type PluginSettings } from "./plugin-settings";
import type { SettingsProblem } from "./problems";

export interface PreviewFile {
  name: string;
  text: string;
}

export interface SettingsPreviewResult {
  settings: PluginSettings;
  strings: PluginLocaleBundle;
  problems: SettingsProblem[];
  /** A file that is not YAML or JSON at all. */
  unreadable: { file: string; reason: string }[];
}

/** Whether a dropped file is the manifest or the locale file, by its name. */
export function previewFileKind(name: string): "manifest" | "locale" | null {
  if (/\.ya?ml$/i.test(name)) return "manifest";
  return /\.json$/i.test(name) ? "locale" : null;
}

export function previewSettings(manifest: PreviewFile, locale: PreviewFile | null): SettingsPreviewResult {
  const unreadable: SettingsPreviewResult["unreadable"] = [];
  const read = (file: PreviewFile, parse: (text: string) => unknown): unknown => {
    try {
      return parse(file.text);
    } catch (err) {
      unreadable.push({ file: file.name, reason: err instanceof Error ? err.message.split("\n")[0] : String(err) });
      return undefined;
    }
  };
  // Read as the install does: a repeated key takes its last value.
  const doc = read(manifest, (text) => YAML.parse(text, { strict: false }));
  const words = locale ? read(locale, JSON.parse) : undefined;
  // Only flat text entries count, as when the node serves the file.
  const strings = Object.fromEntries(
    Object.entries(isObject(words) ? words : {}).filter((e): e is [string, string] => typeof e[1] === "string"),
  );
  const problems: SettingsProblem[] = [];
  const report = (problem: SettingsProblem) => problems.push(problem);
  const gcs = isObject(doc) ? doc.gcs : undefined;
  const settings = parsePluginSettings(isObject(gcs) ? gcs.contributes : undefined, report);
  checkSettings(settings, strings, report);
  return { settings, strings, problems, unreadable };
}
