"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Badge } from "@/components/ui/badge";
import { Search } from "lucide-react";
import { differsFromDefault } from "@/lib/protocol/param-defaults";
import { formatParamNumber } from "@/lib/protocol/param-display";
import type { ParameterValue } from "@/lib/protocol/types";

interface ParamDefaultsDiffProps {
  parameters: ParameterValue[];
  modified: Map<string, number>;
  /** Null while the vehicle's defaults are unknown. */
  defaults: ReadonlyMap<string, number> | null;
}

const ROW = 28;
const COLUMNS = "minmax(0,1fr) 7rem 7rem 7rem";

interface DiffEntry {
  name: string;
  currentValue: number;
  defaultValue: number;
  difference: number;
}

export function ParamDefaultsDiff({ parameters, modified, defaults }: ParamDefaultsDiffProps) {
  const tl = useTranslations("fcPanels.paramDefaultsDiff");
  const [search, setSearch] = useState("");

  const diffs = useMemo(() => {
    const result: DiffEntry[] = [];
    for (const p of parameters) {
      const defaultValue = p.text === undefined ? defaults?.get(p.name) : undefined;
      if (defaultValue === undefined) continue;
      const currentValue = modified.get(p.name) ?? p.value;
      if (differsFromDefault(currentValue, defaultValue)) {
        result.push({ name: p.name, currentValue, defaultValue, difference: currentValue - defaultValue });
      }
    }
    return result;
  }, [parameters, modified, defaults]);

  const filtered = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return diffs.filter((d) => words.every((word) => d.name.toLowerCase().includes(word)));
  }, [diffs, search]);

  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: filtered.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 10 });

  const totalKnown = useMemo(
    () => parameters.filter((p) => p.text === undefined && defaults?.has(p.name)).length,
    [parameters, defaults],
  );

  if (!defaults) {
    return <p className="px-4 py-8 text-center text-xs text-text-tertiary">{tl("unknown")}</p>;
  }

  return (
    <div className="flex h-[70vh] flex-col gap-3">
      {/* Summary */}
      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="warning" size="sm">{tl("nonDefaultCount", { count: diffs.length })}</Badge>
        <Badge variant="neutral" size="sm">{tl("atDefaultCount", { count: totalKnown - diffs.length })}</Badge>
        <span className="text-2xs text-text-tertiary">
          {tl("knownCount", { count: totalKnown })}
        </span>
      </div>

      {/* Search */}
      <div className="relative max-w-xs">
        <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input
          type="text"
          aria-label={tl("filterParams")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tl("filterParams")}
          className="h-7 w-full rounded-md border border-border-default bg-bg-tertiary pl-7 pr-2 text-xs text-text-primary focus-ring placeholder:text-text-tertiary"
        />
      </div>

      <div ref={scroller} role="table" aria-label={tl("diff")} aria-rowcount={filtered.length + 1} className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border-default text-xs">
        <div role="row" className="sticky top-0 z-10 grid border-b border-border-default bg-bg-tertiary py-1.5 text-2xs font-medium text-text-tertiary" style={{ gridTemplateColumns: COLUMNS }}>
          <span role="columnheader" className="px-3">{tl("parameter")}</span>
          <span role="columnheader" className="px-3 text-right">{tl("current")}</span>
          <span role="columnheader" className="px-3 text-right">{tl("default")}</span>
          <span role="columnheader" className="px-3 text-right">{tl("diff")}</span>
        </div>
        {filtered.length === 0 && (
          <p className="px-4 py-8 text-center text-text-tertiary">{diffs.length === 0 ? tl("allAtDefault") : tl("noMatch")}</p>
        )}
        <div className="relative" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map(({ index, start }) => {
            const d = filtered[index];
            return (
              <div
                key={d.name}
                role="row"
                aria-rowindex={index + 2}
                className="absolute inset-x-0 top-0 grid items-center border-b border-border-default/50 font-mono hover:bg-bg-tertiary/50"
                style={{ height: ROW, transform: `translateY(${start}px)`, gridTemplateColumns: COLUMNS }}
              >
                <span role="cell" className="truncate px-3 text-text-primary">{d.name}</span>
                <span role="cell" className="truncate px-3 text-right text-status-warning">{formatParamNumber(d.currentValue)}</span>
                <span role="cell" className="truncate px-3 text-right text-text-secondary">{formatParamNumber(d.defaultValue)}</span>
                <span role="cell" className="truncate px-3 text-right text-text-tertiary">{d.difference > 0 ? "+" : ""}{formatParamNumber(d.difference)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
