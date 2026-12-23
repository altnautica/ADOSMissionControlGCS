"use client";

/**
 * @module fc/workbench/use-spec-fields
 * @description A field of a page's spec as the page shows it now: how it reads
 * beside the other settings, and in a table the cell's full name, "Output 3
 * minimum". The page and what is said about a save use the same words.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { FcFieldSpec, FcTableSpec, FcValues, FcVehicle } from "./page-spec";
import { usePageFields, type PageField } from "./use-page-fields";

/** Rows past 9 go on with letters, as in RNGFNDA_TYPE. */
const rowNumber = (text: string) => (/^[A-Z]$/.test(text) ? text.charCodeAt(0) - 55 : Number(text));

/** Where a name sits in the table; null for one the table has no place for. */
export function tableCell(table: FcTableSpec, param: string): { row: number; col: string } | null {
  const found = table.parse.exec(param)?.groups;
  if (!found || !table.columns.some((c) => c.col === found.col)) return null;
  return { row: rowNumber(found.row) + (table.offset ?? 0), col: found.col };
}

export type FieldAt = (spec: FcFieldSpec, values: FcValues, table?: FcTableSpec) => PageField;

export function useSpecFields(metadata: ReadonlyMap<string, ParamMetadata>, vehicle: FcVehicle): FieldAt {
  const t = useTranslations("fcFields");
  const describe = usePageFields(metadata);
  return useCallback((spec, values, table) => {
    const field = describe(spec.reads ? { ...spec, ...spec.reads(values, vehicle) } : spec, values.get(spec.param));
    const cell = table && tableCell(table, spec.param);
    const column = table?.columns.find((c) => c.col === cell?.col);
    return cell && column ? { ...field, label: `${t(table.row, { n: cell.row })} ${t(column.label)}` } : field;
  }, [describe, vehicle, t]);
}
