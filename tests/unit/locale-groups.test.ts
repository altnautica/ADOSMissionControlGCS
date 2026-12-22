/**
 * @module locale-groups.test
 * @description The app downloads its strings in groups, so a screen must have
 * its groups loaded before it renders. This walks the import graph from the
 * root layout and every page, follows what each `withLocale` and `LocaleGroup`
 * on the way loads, and fails for a component that can render without the
 * group its namespace is in.
 * @license GPL-3.0-only
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import groups from "@/lib/i18n/locale-groups.json";
import { groupOf, type LocaleGroup } from "@/lib/i18n/messages";
import { splitCatalog } from "../../scripts/split-locales.mjs";
import en from "../../locales/en.json";

const SRC = resolve(__dirname, "../../src");

function moduleFile(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (!base) return null;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

const names = (list: string) => [...list.matchAll(/["'](\w+)["']/g)].map((m) => m[1] as LocaleGroup);

/** `import { type A, type B }` and `import type` load nothing. */
function typeOnly(typeKeyword: string | undefined, clause: string): boolean {
  if (typeKeyword) return true;
  const body = clause.trim();
  return body.startsWith("{") && body.slice(1, -1).split(",").every((x) => !x.trim() || x.trim().startsWith("type "));
}

interface Module {
  imports: { file: string; loads: LocaleGroup[] }[];
  namespaces: string[];
}

function readModule(file: string): Module {
  const text = readFileSync(file, "utf8");
  const imports: Module["imports"] = [];
  const add = (spec: string, loads: LocaleGroup[] = []) => {
    const target = moduleFile(file, spec);
    if (target && /\.tsx?$/.test(target) && !target.includes("/src/mock/")) imports.push({ file: target, loads });
  };
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;"']*?)\s*from\s*["']([^"']+)["']/g)) {
    if (!typeOnly(m[1], m[2])) add(m[3]);
  }
  for (const m of text.matchAll(/(?:^|\n)import\s+["']([^"']+)["']/g)) add(m[1]);
  const localized = new Set<number>();
  for (const m of text.matchAll(/withLocale\(\s*(\[[^\]]*\])\s*,\s*\(\)\s*=>\s*import\(\s*["']([^"']+)["']/g)) {
    localized.add(m.index + m[0].lastIndexOf("import("));
    add(m[2], names(m[1]));
  }
  for (const m of text.matchAll(/import\(\s*["']([^"']+)["']/g)) if (!localized.has(m.index)) add(m[1]);
  return {
    imports,
    namespaces: [...text.matchAll(/useTranslations\(\s*["']([^"']+)["']/g)].map((m) => m[1]),
  };
}

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(join(dir, e.name)) : e.name === "page.tsx" ? [join(dir, e.name)] : [],
  );
}

/** What the layouts around a page load before it renders. */
function layoutGroups(page: string): LocaleGroup[] {
  const out: LocaleGroup[] = ["shell"];
  for (let dir = dirname(page); dir.startsWith(SRC); dir = dirname(dir)) {
    const layout = join(dir, "layout.tsx");
    if (!existsSync(layout)) continue;
    for (const m of readFileSync(layout, "utf8").matchAll(/<LocaleGroup groups=\{(\[[^\]]*\])\}/g)) out.push(...names(m[1]));
  }
  return out;
}

/** The groups certain to be loaded when each reachable module renders. */
function loadedByModule(): { loaded: Map<string, Set<LocaleGroup>>; modules: Map<string, Module> } {
  const modules = new Map<string, Module>();
  const loaded = new Map<string, Set<LocaleGroup>>();
  const queue: [string, Set<LocaleGroup>][] = [
    [join(SRC, "app/layout.tsx"), new Set<LocaleGroup>(["shell"])],
    ...pages(join(SRC, "app")).map((p): [string, Set<LocaleGroup>] => [p, new Set(layoutGroups(p))]),
  ];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [file, arriving] = next;
    const known = loaded.get(file);
    const sure = known ? new Set([...known].filter((g) => arriving.has(g))) : arriving;
    if (known && sure.size === known.size) continue;
    loaded.set(file, sure);
    let mod = modules.get(file);
    if (!mod) modules.set(file, (mod = readModule(file)));
    for (const { file: target, loads } of mod.imports) queue.push([target, new Set([...sure, ...loads])]);
  }
  return { loaded, modules };
}

describe("locale groups", () => {
  it("place every namespace in exactly one group", () => {
    const placed = Object.values(groups).flat();
    expect(placed.filter((path, i) => placed.indexOf(path) !== i)).toEqual([]);
    expect(Object.keys(en).filter((ns) => !placed.includes(ns))).toEqual([]);
    const resolves = (path: string) =>
      path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], en) !== undefined;
    expect(placed.filter((path) => !resolves(path))).toEqual([]);
  });

  it("split the catalog without losing or repeating a string", () => {
    const leaves = (node: unknown, path = ""): string[] =>
      typeof node === "object" && node !== null
        ? Object.entries(node).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k))
        : [path];
    const split = Object.values(splitCatalog(en, groups)).flatMap((g) => leaves(g));
    expect(split.length).toBe(leaves(en).length);
    expect(new Set(split)).toEqual(new Set(leaves(en)));
  });

  it("are loaded before any screen that uses them renders", () => {
    const { loaded, modules } = loadedByModule();
    const missing: string[] = [];
    for (const [file, { namespaces }] of modules) {
      for (const ns of new Set(namespaces)) {
        const group = groupOf(ns);
        if (group && !loaded.get(file)?.has(group)) missing.push(`${relative(SRC, file)}: "${ns}" needs "${group}"`);
      }
    }
    expect(missing.sort()).toEqual([]);
  });
});
