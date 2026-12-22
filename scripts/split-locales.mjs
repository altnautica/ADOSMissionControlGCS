#!/usr/bin/env node
/**
 * Split `locales/<lang>.json` into the chunks the app loads: one file per
 * language and group under `src/generated/locales/` (gitignored). A page then
 * downloads the strings it shows and not the whole catalog. Every language is
 * filled up from English here, so the browser never merges catalogs.
 *
 * The groups are in `src/lib/i18n/locale-groups.json`. An entry may be a path
 * into a namespace (`fcPanels.disconnectGuard`): that part moves to its group
 * and the rest of the namespace stays in its own.
 *
 * Usage: node scripts/split-locales.mjs
 * @license GPL-3.0-only
 */

import { mkdirSync, readFileSync, readdirSync, rmSync, watch, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const localesDir = join(root, "locales");
const outDir = join(root, "src/generated/locales");

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/** `over` on top of `base`, key by key. */
function merge(base, over) {
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) {
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : value;
  }
  return out;
}

/** The messages of every group: `{ [group]: catalog }`. */
export function splitCatalog(catalog, groups) {
  const rest = structuredClone(catalog);
  const out = Object.fromEntries(Object.keys(groups).map((group) => [group, {}]));
  // The longest path first, so a part leaves its namespace before the
  // namespace itself is taken.
  const entries = Object.entries(groups)
    .flatMap(([group, paths]) => paths.map((path) => ({ group, path: path.split(".") })))
    .sort((a, b) => b.path.length - a.path.length);
  for (const { group, path } of entries) {
    const key = path.at(-1);
    const parents = path.slice(0, -1);
    const from = parents.reduce((node, part) => node?.[part], rest);
    if (from?.[key] === undefined) continue;
    const to = parents.reduce((node, part) => (node[part] ??= {}), out[group]);
    to[key] = from[key];
    delete from[key];
  }
  // A namespace nobody has placed yet still has to show up somewhere.
  return { ...out, shell: merge(out.shell, rest) };
}

/** Write a file only when its content changes, so a dev server reloads only then. */
function writeIfChanged(path, text) {
  try {
    if (readFileSync(path, "utf8") === text) return;
  } catch {
    // Not there yet.
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function splitLocales() {
  const groups = readJson(join(root, "src/lib/i18n/locale-groups.json"));
  const en = readJson(join(localesDir, "en.json"));
  const files = readdirSync(localesDir).filter((f) => f.endsWith(".json"));
  for (const file of files) {
    const lang = file.slice(0, -".json".length);
    const catalog = lang === "en" ? en : merge(en, readJson(join(localesDir, file)));
    for (const [group, messages] of Object.entries(splitCatalog(catalog, groups))) {
      writeIfChanged(join(outDir, lang, `${group}.json`), JSON.stringify(messages));
    }
  }
}

/** Split now and again whenever a catalog changes. For the dev server. */
export function watchLocales() {
  const run = () => {
    try {
      splitLocales();
    } catch (err) {
      // A catalog caught half-written parses on the next change.
      console.warn("[locales]", err instanceof Error ? err.message : err);
    }
  };
  run();
  let timer;
  watch(localesDir, () => {
    clearTimeout(timer);
    timer = setTimeout(run, 100);
  }).unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  rmSync(outDir, { recursive: true, force: true });
  splitLocales();
}
