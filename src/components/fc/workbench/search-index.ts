/**
 * @module fc/workbench/search-index
 * @description What the settings search looks through: every page this vehicle
 * has, its groups, and each parameter on it by label and by name.
 * @license GPL-3.0-only
 */

import type { FcPageEntry } from "@/components/fc/pages";
import { resolvePage, type PageVehicle } from "./resolve-page";
import { documentedName, readableName } from "./use-page-fields";

export interface SearchItem {
  key: string;
  page: string;
  /** Set for a field; the page itself otherwise. */
  param?: string;
  label: string;
  /** Where it is: the page, or page and group. */
  path: string;
  /** Lowercase text it is found by, beyond the label. */
  words: string;
}

export interface SearchLabels {
  page: (entry: FcPageEntry) => string;
  group: (key: string) => string;
  field: (key: string) => string;
  /** The short name of a parameter whose documented one is long. */
  param: (param: string) => string | undefined;
}

export async function buildSearchIndex(
  entries: readonly FcPageEntry[],
  vehicle: PageVehicle,
  labels: SearchLabels,
): Promise<SearchItem[]> {
  const specs = await Promise.all(entries.map((entry) => entry.spec?.()));
  return entries.flatMap((entry, i): SearchItem[] => {
    const page = labels.page(entry);
    const spec = specs[i];
    const self = { key: entry.id, page: entry.id, label: page, path: "", words: [entry.id, ...(spec?.search ?? [])].join(" ").toLowerCase() };
    if (!spec) return [self];
    const fields = resolvePage(spec, vehicle).flatMap((group) => {
      const title = labels.group(group.spec.title);
      return group.fields.map((f): SearchItem => {
        const human = documentedName(vehicle.metadata.get(f.param));
        return {
          key: `${entry.id}/${f.param}`,
          page: entry.id,
          param: f.param,
          label: f.label ? labels.field(f.label) : labels.param(f.param) || human || readableName(f.short ?? f.param),
          path: `${page} › ${title}`,
          words: `${f.param} ${human ?? ""} ${title}`.toLowerCase(),
        };
      });
    });
    return [self, ...fields];
  });
}

const LIMIT = 40;

/** Matches that hold every word typed, the ones whose label starts with it first. */
export function searchItems(items: readonly SearchItem[], query: string): SearchItem[] {
  const typed = query.trim().toLowerCase();
  if (!typed) return [];
  const parts = typed.split(/\s+/);
  const rank = (item: SearchItem) => {
    const label = item.label.toLowerCase();
    if (label.startsWith(typed)) return item.param ? 1 : 0;
    if (item.param?.toLowerCase().startsWith(typed)) return 2;
    return label.includes(typed) ? 3 : 4;
  };
  return items
    .filter((item) => parts.every((part) => item.label.toLowerCase().includes(part) || item.words.includes(part)))
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, LIMIT)
    .map(({ item }) => item);
}
