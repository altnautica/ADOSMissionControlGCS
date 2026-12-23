"use client";

/**
 * @module ui/menu-search
 * @description The search box above a settings menu. While it holds text its
 * results take the place of the menu; choosing one is the caller's to open.
 * @license GPL-3.0-only
 */

import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { revealIn } from "@/lib/reveal";
import { searchItems, type SearchItem } from "@/lib/search-items";
import { cn } from "@/lib/utils";

export function MenuSearch({ query, onQuery, items, onChoose, label, clearLabel, emptyText, children }: {
  query: string;
  onQuery: (query: string) => void;
  /** What a query looks through; null while it is still being built. */
  items: readonly SearchItem[] | null;
  onChoose: (item: SearchItem) => void;
  label: string;
  clearLabel: string;
  emptyText: string;
  /** The menu, shown while nothing is typed. */
  children: ReactNode;
}) {
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => (query.trim() ? searchItems(items ?? [], query) : []), [items, query]);
  const current = Math.min(active, results.length - 1);

  const choose = (item: SearchItem) => {
    onChoose(item);
    onQuery("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query) {
      e.stopPropagation();
      onQuery("");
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
      <div className="sticky top-0 z-20 bg-bg-secondary p-2">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input
            type="text"
            role="combobox"
            aria-label={label}
            aria-expanded={query !== ""}
            aria-controls={listId}
            aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
            placeholder={label}
            value={query}
            onChange={(e) => {
              onQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-8 w-full rounded-md border border-border-default bg-bg-tertiary pr-7 pl-7 text-ui text-text-primary placeholder:text-text-tertiary focus-ring"
          />
          {query && (
            <button
              type="button"
              aria-label={clearLabel}
              onClick={() => onQuery("")}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded-sm p-0.5 text-text-tertiary hover:text-text-primary focus-ring"
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {query === "" ? children : (
        <div ref={listRef} id={listId} role="listbox" aria-label={label} className="px-2 pb-3">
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
            <p className="px-2 py-4 text-center text-xs text-text-tertiary">{emptyText}</p>
          )}
        </div>
      )}
    </>
  );
}
