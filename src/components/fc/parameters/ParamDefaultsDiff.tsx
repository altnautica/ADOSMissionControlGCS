"use client";

import { useTranslations } from "next-intl";
import { useState, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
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
    if (!search) return diffs;
    const q = search.toUpperCase();
    return diffs.filter((d) => d.name.includes(q));
  }, [diffs, search]);

  const totalKnown = useMemo(
    () => parameters.filter((p) => p.text === undefined && defaults?.has(p.name)).length,
    [parameters, defaults],
  );

  if (!defaults) {
    return <p className="px-4 py-8 text-center text-xs text-text-tertiary">{tl("unknown")}</p>;
  }

  return (
    <div className="flex flex-col gap-3 max-h-[70vh]">
      {/* Summary */}
      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="warning" size="sm">{tl("nonDefaultCount", { count: diffs.length })}</Badge>
        <Badge variant="neutral" size="sm">{tl("atDefaultCount", { count: totalKnown - diffs.length })}</Badge>
        <span className="text-[10px] text-text-tertiary">
          {tl("knownCount", { count: totalKnown })}
        </span>
      </div>

      {/* Search */}
      <div className="relative max-w-xs">
        <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tl("filterParams")}
          className="w-full h-7 pl-7 pr-2 bg-bg-tertiary border border-border-default text-xs font-mono text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-accent-primary transition-colors"
        />
      </div>

      {/* Diff table */}
      <div className="flex-1 overflow-y-auto min-h-0 border border-border-default">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-bg-tertiary border-b border-border-default z-10">
            <tr>
              <th className="px-3 py-1.5 text-left text-text-tertiary font-semibold uppercase tracking-wider text-[10px]">{tl("parameter")}</th>
              <th className="px-3 py-1.5 text-right text-text-tertiary font-semibold uppercase tracking-wider text-[10px] w-28">{tl("current")}</th>
              <th className="px-3 py-1.5 text-right text-text-tertiary font-semibold uppercase tracking-wider text-[10px] w-28">{tl("default")}</th>
              <th className="px-3 py-1.5 text-right text-text-tertiary font-semibold uppercase tracking-wider text-[10px] w-28">{tl("diff")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((d) => (
              <tr key={d.name} className="border-b border-border-default/50 hover:bg-bg-tertiary/50 transition-colors">
                <td className="px-3 py-1.5 font-mono text-text-primary">{d.name}</td>
                <td className={cn(
                  "px-3 py-1.5 text-right font-mono",
                  "text-status-warning"
                )}>
                  {formatParamNumber(d.currentValue)}
                </td>
                <td className="px-3 py-1.5 text-right font-mono text-text-secondary">
                  {formatParamNumber(d.defaultValue)}
                </td>
                <td className={cn(
                  "px-3 py-1.5 text-right font-mono",
                  d.difference > 0 ? "text-status-success" : d.difference < 0 ? "text-status-error" : "text-text-tertiary"
                )}>
                  {d.difference > 0 ? "+" : ""}{formatParamNumber(d.difference)}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-text-tertiary text-xs">
                  {diffs.length === 0
                    ? tl("allAtDefault")
                    : tl("noMatch")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
