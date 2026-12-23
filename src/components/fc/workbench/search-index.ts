/**
 * @module fc/workbench/search-index
 * @description What the settings search looks through: every page this vehicle
 * has, its groups, and each parameter on it by label and by name.
 * @license GPL-3.0-only
 */

import type { FcPageEntry } from "@/components/fc/pages";
import type { SearchItem } from "@/lib/search-items";
import { resolvePage, type PageVehicle } from "./resolve-page";
import { documentedName, readableName } from "./use-page-fields";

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
