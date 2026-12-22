/**
 * @module lib/i18n/messages
 * @description The strings this page has loaded. The shell's group comes with
 * the app; every other group loads with the first screen that shows it, and a
 * language change reloads the groups in use.
 *
 * `scripts/split-locales.mjs` writes the groups from `locales/`, each already
 * filled up from English.
 * @license GPL-3.0-only
 */

import shellMessages from "@/generated/locales/en/shell.json";
import groups from "./locale-groups.json";

export type LocaleGroup = keyof typeof groups;
export type Messages = Record<string, unknown>;

export interface LoadedMessages {
  locale: string;
  messages: Messages;
}

let current: LoadedMessages = { locale: "en", messages: shellMessages };
/** The groups `current` holds. */
let held: ReadonlySet<LocaleGroup> = new Set<LocaleGroup>(["shell"]);
/** The groups any screen has asked for, kept across a language change. */
const wanted = new Set<LocaleGroup>(["shell"]);
let wantedLocale = "en";

const listeners = new Set<() => void>();
const chunks = new Map<string, Promise<Messages>>([["en/shell", Promise.resolve(shellMessages)]]);

function loadChunk(locale: string, group: LocaleGroup): Promise<Messages> {
  const key = `${locale}/${group}`;
  let chunk = chunks.get(key);
  if (!chunk) {
    chunk = import(`../../generated/locales/${locale}/${group}.json`).then((m: { default: Messages }) => m.default);
    // A failed download is tried again by the next screen that needs it.
    chunk.catch(() => chunks.delete(key));
    chunks.set(key, chunk);
  }
  return chunk;
}

function isRecord(value: unknown): value is Messages {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Groups are disjoint, but two may hold different parts of one namespace. */
function join(a: Messages, b: Messages): Messages {
  const out = { ...a };
  for (const [key, value] of Object.entries(b)) {
    const known = out[key];
    out[key] = isRecord(known) && isRecord(value) ? join(known, value) : value;
  }
  return out;
}

async function refresh(): Promise<void> {
  const locale = wantedLocale;
  const names = [...wanted];
  const loaded = await Promise.all(names.map((group) => loadChunk(locale, group)));
  // A later request (another group, another language) has the last word.
  if (locale !== wantedLocale) return refresh();
  if (current.locale === locale && names.every((group) => held.has(group))) return;
  current = { locale, messages: loaded.reduce(join, {}) };
  held = new Set(names);
  for (const listener of listeners) listener();
}

/** Resolves once every group is in {@link getMessages}, in the current language. */
export async function loadLocaleGroups(names: readonly LocaleGroup[]): Promise<void> {
  for (const name of names) wanted.add(name);
  await refresh();
}

/** Switch language. An unknown one, or one that fails to load, reads as English. */
export async function setMessagesLocale(locale: string): Promise<void> {
  wantedLocale = locale;
  try {
    await refresh();
  } catch (err) {
    console.warn("[locales] could not load", locale, err);
    if (wantedLocale !== locale || locale === "en") return;
    wantedLocale = "en";
    await refresh();
  }
}

export function getMessages(): LoadedMessages {
  return current;
}

export function hasLocaleGroups(names: readonly LocaleGroup[]): boolean {
  return names.every((name) => held.has(name));
}

export function subscribeMessages(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The group that holds a message path, by its longest entry. */
export function groupOf(path: string): LocaleGroup | null {
  let best: { group: LocaleGroup; length: number } | null = null;
  for (const [group, entries] of Object.entries(groups) as [LocaleGroup, string[]][]) {
    for (const entry of entries) {
      if (path !== entry && !path.startsWith(`${entry}.`)) continue;
      if (!best || entry.length > best.length) best = { group, length: entry.length };
    }
  }
  return best?.group ?? null;
}
