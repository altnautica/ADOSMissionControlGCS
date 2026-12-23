"use client";

/**
 * @module fc/workbench/ConfigSearch
 * @description Search box over this vehicle's configuration. While it holds
 * text its results take the place of the navigation; choosing one opens the
 * page and brings the field into view.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { FcPageEntry } from "@/components/fc/pages";
import { MenuSearch } from "@/components/ui/menu-search";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import type { SearchItem } from "@/lib/search-items";
import { buildSearchIndex } from "./search-index";
import { useVehicleParams } from "./use-vehicle-params";
import { firmwareFamily, type GateVehicle } from "./vehicle-gate";

export function ConfigSearch({ entries, vehicle, onOpen, children }: {
  entries: readonly FcPageEntry[];
  vehicle: GateVehicle;
  onOpen: (page: string, param?: string) => void;
  /** The navigation, shown while nothing is typed. */
  children: ReactNode;
}) {
  const t = useTranslations("fcWorkbench");
  const [query, setQuery] = useState("");
  const items = useSearchIndex(entries, vehicle, query !== "");
  return (
    <MenuSearch
      query={query}
      onQuery={setQuery}
      items={items}
      onChoose={(item) => onOpen(item.page, item.param)}
      label={t("search")}
      clearLabel={t("clearSearch")}
      emptyText={t("noResults")}
    >
      {children}
    </MenuSearch>
  );
}

/** Built the first time something is typed, for which the pages' specs load, and kept until the vehicle or its pages change. */
function useSearchIndex(entries: readonly FcPageEntry[], vehicle: GateVehicle, wanted: boolean): SearchItem[] | null {
  const tNav = useTranslations("fcNav");
  const tGroup = useTranslations("fcGroups");
  const tField = useTranslations("fcFields");
  const tParam = useTranslations("fcParams");
  const metadata = useParamMetadataMap();
  const { names } = useVehicleParams();
  const [index, setIndex] = useState<{ of: object; items: SearchItem[] } | null>(null);
  const { firmwareType, vehicleClass } = vehicle;
  /** What an index is built from; another object only when that changed. */
  const source = useMemo(() => firmwareType && {
    entries,
    vehicle: { family: firmwareFamily(firmwareType), vehicleClass: vehicleClass ?? null, names, metadata },
    labels: {
      page: (entry: FcPageEntry) => tNav(entry.labelKey), group: tGroup, field: tField,
      param: (p: string) => (tParam.has(p) ? tParam(p) : undefined),
    },
  }, [entries, firmwareType, vehicleClass, names, metadata, tNav, tGroup, tField, tParam]);
  const built = index !== null && index.of === source;
  useEffect(() => {
    if (!wanted || !source || built) return;
    let current = true;
    void buildSearchIndex(source.entries, source.vehicle, source.labels)
      .then((items) => { if (current) setIndex({ of: source, items }); });
    return () => { current = false; };
  }, [wanted, source, built]);
  // The last one serves while a new one is built.
  return index?.items ?? null;
}
