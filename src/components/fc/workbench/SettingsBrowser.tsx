"use client";

/**
 * @module fc/workbench/SettingsBrowser
 * @description Every setting a firmware has: a searchable list beside the one
 * picked. The list draws only what is in view, so hundreds of rows stay quick.
 * @license GPL-3.0-only
 */

import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";

export interface BrowsedSetting {
  name: string;
  /** Its value as text. A function is called for the rows in view only. */
  value: string | (() => string);
  /** Searched beside the name. */
  about?: string;
  changed: boolean;
}

const ROW = 32;

export function SettingsBrowser({ settings, loading, detail }: {
  settings: readonly BrowsedSetting[];
  loading: boolean;
  /** The editor of the picked setting. */
  detail: (name: string) => ReactNode;
}) {
  const t = useTranslations("fcTables");
  const [query, setQuery] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const wanted = useDeferredValue(query.trim().toLowerCase().replaceAll(" ", "_"));
  const words = useDeferredValue(query.trim().toLowerCase());
  const matching = useMemo(
    () => settings.filter((s) => !wanted || s.name.toLowerCase().includes(wanted) || s.about?.toLowerCase().includes(words)),
    [settings, wanted, words],
  );
  const rows = useMemo(() => (onlyChanged ? matching.filter((s) => s.changed) : matching), [matching, onlyChanged]);
  // The one being edited stays while the list is read again, and when a save takes it off the changed ones.
  const current = picked !== null && (settings.length === 0 || matching.some((s) => s.name === picked)) ? picked : rows[0]?.name;
  const list = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => list.current, estimateSize: () => ROW, overscan: 10 });
  return (
    <div className="grid min-h-[420px] flex-1 gap-3 @min-[820px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Card state={loading ? "loading" : "ready"} padding={false} className="min-h-[320px]" bodyClassName="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-border-default px-3 py-2">
          <Search size={14} className="shrink-0 text-text-tertiary" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchSettings")} aria-label={t("searchSettings")}
            className="h-7 min-w-0 flex-1 bg-transparent text-ui text-text-primary outline-none placeholder:text-text-tertiary" />
          <Toggle label={t("onlyChanged")} checked={onlyChanged} onChange={setOnlyChanged} />
          <span className="font-mono text-2xs text-text-tertiary">{rows.length}</span>
        </div>
        <div ref={list} className="min-h-0 flex-1 basis-0 overflow-y-auto" role="listbox" aria-label={t("settings")}>
          {rows.length === 0 && <p className="p-6 text-center text-xs text-text-tertiary">{t("noMatch")}</p>}
          <div className="relative" style={{ height: virtual.getTotalSize() }}>
            {virtual.getVirtualItems().map((item) => {
              const s = rows[item.index];
              return (
                <button
                  key={s.name}
                  type="button"
                  role="option"
                  aria-selected={s.name === current}
                  onClick={() => setPicked(s.name)}
                  style={{ height: ROW, transform: `translateY(${item.start}px)` }}
                  className={cn("absolute inset-x-0 top-0 flex cursor-pointer items-center gap-3 px-3 text-left font-mono text-xs focus-ring", s.name === current ? "bg-bg-tertiary text-text-primary" : "text-text-secondary hover:bg-bg-tertiary/50")}
                >
                  {s.changed && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent-primary" />}
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="max-w-[45%] truncate text-text-primary">{typeof s.value === "function" ? s.value() : s.value}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>
      {current !== undefined && (
        <div className="self-start" onFocus={() => setPicked(current)}>
          <Card title={current} className="h-auto">{detail(current)}</Card>
        </div>
      )}
    </div>
  );
}
