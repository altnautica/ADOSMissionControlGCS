"use client";

/**
 * @module aircraft-setup/StepValues
 * @description The tables of a setup step: what it will write to the flight
 * controller, and what it reads live or ended with, in words.
 * @license GPL-3.0-only
 */

import { ChevronRight } from "lucide-react";

import { usePageFields } from "@/components/fc/workbench/use-page-fields";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { rowChanges } from "@/lib/fc-setup/overview";
import { formatValue, hasSetupText, optionText, paramNote, setupLabel, setupText } from "@/lib/fc-setup/strings";
import type { ParamRow, SetupValue } from "@/lib/fc-setup/types";
import { cn } from "@/lib/utils";

/** The parameters a step will write, closed under "What this changes" with how
 *  many of them differ now, each named and valued as the configuration pages
 *  do, with its parameter name in small type, what it is for when the spec says
 *  (the obstacle backstop rows), and the FC's current value → the new one when
 *  the engine read it. A row the FC already holds reads dim. */
export function ParamTable({ step, rows, compact = false }: { step: string; rows: ParamRow[]; compact?: boolean }) {
  const heading = `setup.${step}.params`;
  const fieldOf = usePageFields(useParamMetadataMap());
  return (
    <details className="group rounded-md border border-border-default bg-bg-tertiary/40" data-testid="setup-params">
      <summary className={cn("flex cursor-pointer list-none items-center gap-2 px-3 font-semibold text-text-primary", compact ? "min-h-8 text-xs" : "min-h-12 text-sm")}>
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
        {setupText("setup.overview.changes")}
        <span className="font-normal text-text-tertiary">({rows.filter(rowChanges).length})</span>
      </summary>
      <div className="px-3 pb-3">
        {hasSetupText(heading) && <h3 className="mb-1 text-2xs font-semibold text-text-tertiary">{setupText(heading)}</h3>}
        <dl className={cn("grid grid-cols-[minmax(0,1fr)_fit-content(45%)] gap-x-4 gap-y-1", compact ? "text-xs" : "text-sm")}>
          {rows.map((r) => {
            const note = paramNote(step, r.name);
            const have = r.have ?? null;
            const same = have !== null && have === r.value;
            const field = fieldOf({ param: r.name }, have ?? undefined);
            const shown = (v: SetupValue) => (typeof v === "number" ? field.format(v) : formatValue(v));
            return (
              <div key={r.name} className={cn("contents", same && "[&>*]:opacity-50")} data-same={same || undefined}>
                <dt className="min-w-0 text-text-secondary">
                  {field.label !== r.name && <span className="mr-2 text-text-primary">{field.label}</span>}
                  <span className={cn("font-mono", field.label === r.name ? "text-text-primary" : "break-all text-2xs text-text-tertiary")}>{r.name}</span>
                  {note && <span className="block text-xs">{note}</span>}
                </dt>
                <dd className="text-right tabular-nums text-text-primary">
                  {have !== null && !same && <span className="text-text-tertiary">{shown(have)} → </span>}
                  {shown(r.value)}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </details>
  );
}

type ValueGroup = "live" | "result";

/** A row in words. A result that only repeats an answer the operator gave
 *  has no text of its own, so it reads as that input does. */
function inWords(group: ValueGroup, key: string, value: unknown, args?: Record<string, SetupValue>): [string, string] {
  const input = `setup.input.${key}`;
  if (group === "result" && !hasSetupText(`setup.result.${key}`) && hasSetupText(input)) {
    return [setupText(input), optionText(input, value as SetupValue, null)];
  }
  return [setupLabel(group, key, args), formatValue(value)];
}

export function ValueRows({ group, rows, args, compact = false }: { group: ValueGroup; rows: Array<[string, unknown]>; args?: Record<string, SetupValue>; compact?: boolean }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(0,1fr)_fit-content(60%)] gap-x-4 gap-y-0.5", compact ? "text-xs" : "text-sm")}>
      {rows.map(([key, value]) => {
        const [label, shown] = inWords(group, key, value, args);
        return (
          <div key={key} className="contents">
            <dt className="min-w-0 break-words text-text-secondary">{label}</dt>
            <dd className="min-w-0 break-words text-right tabular-nums text-text-primary">{shown}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function ValueTable({ title, ok, ...rows }: { title: string; ok?: boolean } & Parameters<typeof ValueRows>[0]) {
  return (
    <div className={cn("rounded-md border px-3 py-2", ok ? "border-status-success/40 bg-status-success/5" : "border-border-default bg-bg-tertiary/40")}>
      <h3 className="mb-1 text-2xs font-semibold text-text-tertiary">{title}</h3>
      <ValueRows {...rows} />
    </div>
  );
}
