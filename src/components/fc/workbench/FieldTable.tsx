"use client";

/**
 * @module fc/workbench/FieldTable
 * @description Numbered parameters as a table: one row per output, channel or
 * rotor and one column per setting, instead of a hundred rows that repeat it.
 * @license GPL-3.0-only
 */

import { Fragment, useId } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { FieldControl, noteClass, TippedLabel, useFieldLock, useFieldNote, type FieldNote } from "./FieldRow";
import { useLockReasonId } from "./ArmedFields";
import { FieldInfo } from "./FieldInfo";
import type { PageModel } from "./page-model";
import type { FcTableSpec } from "./page-spec";
import type { PageField } from "./use-page-fields";
import { tableCell } from "./use-spec-fields";

export function FieldTable({ table, fields, model }: { table: FcTableSpec; fields: readonly PageField[]; model: PageModel }) {
  const t = useTranslations("fcFields");
  const tableId = useId();
  const noteOf = useFieldNote(model);
  const rows = new Map<number, Map<string, PageField>>();
  for (const field of fields) {
    const cell = tableCell(table, field.param);
    if (cell) rows.set(cell.row, (rows.get(cell.row) ?? new Map()).set(cell.col, field));
  }
  const columns = table.columns.flatMap((column) => {
    const sample = [...rows.values()].find((cells) => cells.has(column.col))?.get(column.col);
    return sample ? [{ ...column, sample }] : [];
  });
  const widths = columns.some((column) => column.wide) ? SHARED : WIDTH;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-x-1.5 border-spacing-y-0 text-ui">
        <thead>
          <tr className="text-left text-2xs text-text-tertiary">
            <td />
            {columns.map(({ col, label, sample }) => (
              <th key={col} scope="col" className="pb-1 align-bottom font-medium">
                {/* In the flow of the words, so a narrow column wraps before the table outgrows its card. */}
                <TippedLabel subject={t(label)} tip={<FieldInfo name={sample.param} metadata={model.metadata} field={sample} />}>
                  {t(label)}{sample.unit && <span className="font-normal"> ({sample.unit})</span>}
                </TippedLabel>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...rows].sort(([a], [b]) => a - b).map(([n, cells]) => {
            const notes = new Map([...cells].flatMap(([col, field]) => {
              const note = noteOf(field);
              return note ? [[col, note] as const] : [];
            }));
            // Two cells of a pair say the same thing once.
            const said = [...new Map([...notes.values()].map((note) => [note.text, note])).values()];
            const noteId = `${tableId}-${n}`;
            return (
              <Fragment key={n}>
                <tr>
                  <th scope="row" className="h-9 w-px pr-2 text-left font-normal whitespace-nowrap text-text-secondary">{t(table.row, { n })}</th>
                  {columns.map(({ col, wide }) => {
                    const field = cells.get(col);
                    return (
                      <td key={col} className={cn(field && (wide ? "w-56 min-w-32" : widths[field.kind]))}>
                        {field && <Cell field={field} model={model} longNames={wide || table.wide} note={notes.get(col) ?? null} describedBy={notes.has(col) ? noteId : undefined} />}
                      </td>
                    );
                  })}
                </tr>
                {said.length > 0 && (
                  <tr>
                    <td />
                    <td id={noteId} colSpan={columns.length} className="pb-1">
                      {said.map((note) => <p key={note.text} className={noteClass(note)}>{note.text}</p>)}
                    </td>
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

/** A list of names gets twice the room of a number. */
const WIDTH = { number: "w-24 min-w-12", slider: "w-24 min-w-12", toggle: "w-14", enum: "w-48 min-w-22", bitmask: "w-48 min-w-22" } as const;
/** Beside a `wide` column the other lists are short words. */
const SHARED = { ...WIDTH, enum: "w-24 min-w-22", bitmask: "w-24 min-w-22" } as const;

function Cell({ field, model, longNames, note, describedBy }: { field: PageField; model: PageModel; longNames: boolean | undefined; note: FieldNote | null; describedBy: string | undefined }) {
  const t = useTranslations("fcWorkbench");
  const { locked, reason } = useFieldLock(field);
  const reasonId = useLockReasonId();
  const changed = model.dirty.has(field.param);
  const before = changed ? model.previous(field.param) : undefined;
  return (
    <div
      data-param={field.param}
      title={reason ?? (before === undefined ? undefined : t("was", { value: field.format(before) }))}
      className={cn("flex items-center rounded-md", (field.kind === "enum" || field.kind === "bitmask") && cn("[contain:inline-size]", longNames ? "min-w-28" : "min-w-22"), changed && "ring-1 ring-accent-primary")}
    >
      <FieldControl field={field.kind === "slider" ? { ...field, kind: "number" } : field} model={model} locked={locked} note={note} describedBy={describedBy ?? (reason && reasonId)} />
    </div>
  );
}
