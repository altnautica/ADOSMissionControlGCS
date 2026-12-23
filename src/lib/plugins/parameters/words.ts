/**
 * @module plugins/parameters/words
 * @description The words a settings panel shows. A manifest string is either
 * plain text or a key into the plugin's own locale bundle; a key the bundle
 * does not have is made readable ("settings.followMode" becomes "Follow
 * mode"), never shown as written.
 * @license GPL-3.0-only
 */

import type { PluginLocaleBundle } from "@/lib/plugins/plugin-locale";
import type { PluginParameter } from "./schema";
import type { SettingOption, SettingValue } from "./settings";

/** Unit suffixes a parameter key may end in. */
const KEY_UNITS: Readonly<Record<string, string>> = {
  m: "m",
  s: "s",
  ms: "ms",
  deg: "°",
  dps: "°/s",
  mps: "m/s",
  hz: "Hz",
  pct: "%",
  c: "°C",
};

/** A last segment that says what the string is, not what it is about. */
const GENERIC_SEGMENT: Readonly<Record<string, true>> = { title: true, label: true, name: true, help: true, description: true };

/** Whether a manifest string is a locale key rather than text. */
export function isStringKey(text: string): boolean {
  return /^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(text);
}

/** "followMode" and "follow_mode" as "Follow mode". Capitals stay as written. */
function sentence(token: string): string {
  const words = token
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()))
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A key made readable. A unit suffix goes into brackets, unless the control
 * already shows a unit. */
export function readableKey(key: string, unit?: string): string {
  const segments = key.split(".").filter(Boolean);
  const last = segments.pop() ?? key;
  const token = segments.length > 0 && Object.hasOwn(GENERIC_SEGMENT, last) ? segments[segments.length - 1] : last;
  const suffix = /^(.+)_([a-z]+)$/i.exec(token);
  const known = suffix && Object.hasOwn(KEY_UNITS, suffix[2].toLowerCase()) ? KEY_UNITS[suffix[2].toLowerCase()] : null;
  if (!suffix || known === null) return sentence(token) || key;
  return unit === undefined ? `${sentence(suffix[1])} (${known})` : sentence(suffix[1]);
}

/** A manifest string in the plugin's words. */
export function manifestWords(strings: PluginLocaleBundle, text: string): string {
  if (Object.hasOwn(strings, text)) return strings[text];
  return isStringKey(text) ? readableKey(text) : text;
}

/** A manifest sentence (help, a description, a warning), or null when its text
 * is missing: a sentence made from a key says nothing. */
export function manifestSentence(strings: PluginLocaleBundle, text: string | undefined): string | null {
  if (!text) return null;
  return Object.hasOwn(strings, text) || !isStringKey(text) ? manifestWords(strings, text) : null;
}

export function parameterLabel(param: Pick<PluginParameter, "key" | "ui">, strings: PluginLocaleBundle): string {
  return param.ui?.label ? manifestWords(strings, param.ui.label) : readableKey(param.key, param.ui?.unit);
}

/** A declared value without words of its own: "strict_mode" reads "Strict
 * mode"; numbers and text with capitals or spaces stay as they are. */
function valueWords(value: SettingValue): string {
  return typeof value === "string" && /^[a-z][a-z\d_-]*$/.test(value) ? sentence(value) : String(value);
}

/** The choices of a parameter in display order, worded: its `options`, then
 * any enum value without one. An enum value's word is `<key>.<value>` in the
 * plugin's bundle. */
export function parameterOptions(param: PluginParameter, strings: PluginLocaleBundle): SettingOption[] {
  const declared: SettingOption[] = (param.ui?.options ?? []).map((o) => ({
    ...o,
    label: manifestWords(strings, o.label),
    description: manifestSentence(strings, o.description) ?? undefined,
  }));
  const rest = (param.schema.enum ?? [])
    .filter((v) => !declared.some((o) => o.value === v))
    .map((value) => {
      const key = `${param.key}.${String(value)}`;
      return { value, label: Object.hasOwn(strings, key) ? strings[key] : valueWords(value) };
    });
  return [...declared, ...rest];
}
