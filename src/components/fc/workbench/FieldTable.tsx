"use client";

/**
 * @module fc/workbench/FieldTable
 * @description Numbered parameters as a table: one row per output, channel or
 * rotor and one column per setting, instead of a hundred rows that repeat it.
 * @license GPL-3.0-only
 */

import { Fragment, useId } from "react";
import { useTranslations } from "next-intl";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";
import { FieldControl, useFieldLock } from "./FieldRow";
import { FieldInfo } from "./FieldInfo";
import type { PageModel } from "./page-model";
import type { FcTableSpec } from "./page-spec";
import type { PageField } from "./use-page-fields";

/** Rows past 9 go on with letters, as in RNGFNDA_TYPE. */
const rowNumber = (text: string) => (/^[A-Z]$/.test(text) ? text.charCodeAt(0) - 55 : Number(text));

/** Where a name sits in the table; null for one the table has no place for. */
export function tableCell(table: FcTableSpec, param: string): { row: number; col: string } | null {
  const found = table.parse.exec(param)?.groups;
  if (!found || !table.columns.some((c) => c.col === found.col)) return null;
  return { row: rowNumber(found.row) + (table.offset ?? 0), col: found.col };
}

export function FieldTable({ table, fields, model }: { table: FcTableSpec; fields: readonly PageField[]; model: PageModel }) {
  const t = useTranslations("fcFields");
  const tableId = useId();
  const rows = new Map<number, Map<string, PageField>>();
  for (const field of fields) {
    const cell = tableCell(table, field.param);
    if (cell) rows.set(cell.row, (rows.get(cell.row) ?? new Map()).set(cell.col, field));
  }
  const columns = table.columns.flatMap((column) => {
    const sample = [...rows.values()].find((cells) => cells.has(column.col))?.get(column.col);
    return sample ? [{ ...column, sample }] : [];
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-x-1.5 border-spacing-y-0 text-ui">
        <thead>
          <tr className="text-left text-2xs text-text-tertiary">
            <td />
            {columns.map(({ col, label, sample }) => (
              <th key={col} scope="col" className="pb-1 align-bottom font-medium">
                <span className="inline-flex items-center gap-1">
                  <span>{t(label)}{sample.unit && <span className="font-normal"> ({sample.unit})</span>}</span>
                  <HelpTip subject={t(label)}><FieldInfo name={sample.param} metadata={model.metadata} /></HelpTip>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...rows].sort(([a], [b]) => a - b).map(([n, cells]) => {
            const problems = new Set([...cells.values()].flatMap((field) => field.problem ?? []));
            const problemId = `${tableId}-${n}`;
            return (
              <Fragment key={n}>
                <tr>
                  <th scope="row" className="h-9 w-px pr-2 text-left font-normal whitespace-nowrap text-text-secondary">{t(table.row, { n })}</th>
                  {columns.map(({ col }) => {
                    const field = cells.get(col);
                    return (
                      <td key={col} className={cn(field && WIDTH[field.kind])}>
                        {field && <Cell field={field} model={model} describedBy={field.problem && problemId} />}
                      </td>
                    );
                  })}
                </tr>
                {problems.size > 0 && (
                  <tr>
                    <td />
                    <td id={problemId} colSpan={columns.length} className="pb-1 text-2xs text-status-error">{[...problems].join(" ")}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const WIDTH = { number: "w-24 min-w-14", slider: "w-24 min-w-14", toggle: "w-14", enum: "min-w-24", bitmask: "min-w-24" } as const;

function Cell({ field, model, describedBy }: { field: PageField; model: PageModel; describedBy: string | undefined }) {
  const t = useTranslations("fcWorkbench");
  const { locked, reason } = useFieldLock(field);
  const changed = model.dirty.has(field.param);
  const before = changed ? model.previous(field.param) : undefined;
  return (
    <div
      data-param={field.param}
      title={reason ?? (before === undefined ? undefined : t("was", { value: field.format(before) }))}
      className={cn("flex items-center rounded-md", (field.kind === "enum" || field.kind === "bitmask") && "min-w-24 [contain:inline-size]", changed && "ring-1 ring-accent-primary")}
    >
      <FieldControl field={field.kind === "slider" ? { ...field, kind: "number" } : field} model={model} locked={locked} describedBy={describedBy} />
    </div>
  );
}
