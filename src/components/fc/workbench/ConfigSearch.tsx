"use client";

/**
 * @module fc/workbench/ConfigSearch
 * @description Search box over this vehicle's configuration. While it holds
 * text its results take the place of the navigation; choosing one opens the
 * page and brings the field into view.
 * @license GPL-3.0-only
 */

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import type { FcPageEntry } from "@/components/fc/pages";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { revealIn } from "@/lib/reveal";
import { cn } from "@/lib/utils";
import { searchItems, type SearchItem } from "@/lib/search-items";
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
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const items = useSearchIndex(entries, vehicle, query !== "");
  const results = useMemo(() => searchItems(items ?? [], query), [items, query]);
  const current = Math.min(active, results.length - 1);

  const choose = (item: SearchItem) => {
    onOpen(item.page, item.param);
    setQuery("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query) {
      e.stopPropagation();
      setQuery("");
    } else if (e.key === "Enter" && results[current]) {
      choose(results[current]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(results.length - 1, current + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      const option = document.getElementById(`${listId}-${next}`);
      const scroller = listRef.current?.closest("nav");
      // Centred, so a result never stops under the search box that stays on top.
      if (option && scroller) revealIn(scroller, option);
    }
  };

  return (
    <>
      <div className="sticky top-0 z-10 bg-bg-secondary p-2">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input
            type="text"
            role="combobox"
            aria-label={t("search")}
            aria-expanded={query !== ""}
            aria-controls={listId}
            aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
            placeholder={t("search")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-8 w-full rounded-md border border-border-default bg-bg-tertiary pr-7 pl-7 text-ui text-text-primary placeholder:text-text-tertiary focus-ring"
          />
          {query && (
            <button type="button" aria-label={t("clearSearch")} onClick={() => setQuery("")}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded-sm p-0.5 text-text-tertiary hover:text-text-primary focus-ring">
              <X size={13} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {query === "" ? children : (
        <div ref={listRef} id={listId} role="listbox" aria-label={t("search")} className="px-2 pb-3">
          {results.map((item, i) => (
            <div
              key={item.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(item)}
              className={cn("cursor-pointer rounded-md px-2 py-1.5", i === current && "bg-bg-tertiary")}
            >
              <span className="block text-ui leading-tight text-text-primary">{item.label}</span>
              {item.path && <span className="mt-0.5 block text-2xs text-text-tertiary">{item.path}</span>}
              {item.param && item.param !== item.label && (
                <span className="block truncate font-mono text-2xs text-text-tertiary">{item.param}</span>
              )}
            </div>
          ))}
          {items && results.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-text-tertiary">{t("noResults")}</p>
          )}
        </div>
      )}
    </>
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
