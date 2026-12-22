"use client";

/**
 * @module history/HistoryTable
 * @description The paged flight list. Column headers sort by button, and each
 * flight's name is a button, so the list works from the keyboard. Beside an
 * open flight (`compact`) a row folds into two lines: name over drone and date.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, HardDrive, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { cn, formatDate } from "@/lib/utils";
import type { FlightRecord } from "@/lib/types";
import { FlightDuration, FlightStatusBadge } from "./FlightStatus";

const PAGE_SIZE = 20;

export type SortKey =
  | "date"
  | "drone"
  | "duration"
  | "distance"
  | "maxAlt"
  | "battery";

export type SortDir = "asc" | "desc";

interface HistoryTableProps {
  records: FlightRecord[];
  selectedId: string | null;
  onSelect: (record: FlightRecord) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string, range: boolean) => void;
  onSelectAllPage: (ids: string[], allSelected: boolean) => void;
  sortKey: SortKey;
  sortDir: SortDir;
  onSortChange: (key: SortKey) => void;
  compact?: boolean;
  /** Showing the trash: an empty list reads "Trash is empty". */
  trashMode?: boolean;
  /** Clears search and filters; offered when no flight matches them. */
  onResetFilters?: () => void;
  /** Actions for the selected rows, shown over the pagination. */
  bulkBar?: ReactNode;
}

export function HistoryTable({
  records,
  selectedId,
  onSelect,
  selectedIds,
  onToggleSelect,
  onSelectAllPage,
  sortKey,
  sortDir,
  onSortChange,
  compact = false,
  trashMode = false,
  onResetFilters,
  bulkBar,
}: HistoryTableProps) {
  const t = useTranslations("history");
  const fmt = useUnitFormat();
  const [page, setPage] = useState(0);

  // Page is clamped at render-time via safePage; no effect needed.
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRecords = records.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const from = records.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const to = Math.min((safePage + 1) * PAGE_SIZE, records.length);

  const pageIds = pageRecords.map((r) => r.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));

  const sortHeader = (key: SortKey, label: string, numeric = false) => {
    const active = sortKey === key;
    const Arrow = sortDir === "desc" ? ArrowDown : ArrowUp;
    return (
      <th
        scope="col"
        aria-sort={active ? (sortDir === "desc" ? "descending" : "ascending") : "none"}
        className={cn("px-1.5 py-1 font-medium", numeric ? "text-right" : "text-left")}
      >
        <button
          type="button"
          onClick={() => onSortChange(key)}
          className={cn(
            "inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm px-1.5 transition-colors duration-press hover:text-text-primary focus-ring",
            active ? "text-text-primary" : "text-text-secondary",
          )}
        >
          {label}
          {active && <Arrow size={12} aria-hidden />}
        </button>
      </th>
    );
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <div className="overflow-auto flex-1">
        <table className={cn("w-full text-xs", compact && "table-fixed")}>
          <thead className="sticky top-0 z-10 bg-bg-primary shadow-[inset_0_-1px_0_var(--color-border-default)]">
            <tr>
              <th scope="col" className="w-9 px-3 py-1">
                <input
                  type="checkbox"
                  checked={allOnPageSelected}
                  onChange={() => onSelectAllPage(pageIds, allOnPageSelected)}
                  aria-label={t("selectAll")}
                />
              </th>
              {sortHeader("date", compact ? t("flight") : t("date"))}
              {!compact && sortHeader("drone", t("drone"))}
              {compact ? (
                <th scope="col" className="w-28 px-3 py-1 text-right font-medium text-text-secondary">{t("status")}</th>
              ) : (
                <>
                  {sortHeader("duration", t("duration"), true)}
                  {sortHeader("distance", t("distance"), true)}
                  {sortHeader("maxAlt", t("maxAlt"), true)}
                  {sortHeader("battery", t("battUsed"), true)}
                  <th scope="col" className="w-36 px-3 py-1 text-left font-medium text-text-secondary">{t("status")}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {records.length === 0 && (
              <tr>
                <td colSpan={compact ? 3 : 8} className="px-3 py-8 text-center text-text-secondary">
                  {trashMode ? (
                    t("trashIsEmpty")
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <span>{t("noFlightsMatch")}</span>
                      {onResetFilters && (
                        <Button variant="secondary" size="sm" icon={<X size={14} />} onClick={onResetFilters}>
                          {t("reset")}
                        </Button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            )}
            {pageRecords.map((rec) => {
              const checked = selectedIds.has(rec.id);
              const open = selectedId === rec.id;
              const date = rec.startTimeUnknown ? t("dateUnknown") : formatDate(rec.startTime ?? rec.date);
              const place = [rec.locality, rec.country].filter(Boolean).join(", ");
              const second = compact
                ? [rec.droneName, rec.customName && date].filter(Boolean).join(" · ")
                : rec.customName && date;
              return (
                <tr
                  key={rec.id}
                  onClick={() => onSelect(rec)}
                  className={cn(
                    "border-b border-border-default cursor-pointer transition-colors",
                    open ? "bg-accent-primary/10" : checked ? "bg-accent-primary/5" : "hover:bg-bg-tertiary",
                  )}
                >
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onToggleSelect(rec.id, (e.nativeEvent as MouseEvent).shiftKey)}
                      aria-label={t("selectFlight", { drone: rec.customName ?? rec.droneName })}
                    />
                  </td>
                  <td className="px-3 py-2">
                    {/* The press bubbles to the row, which opens the flight. */}
                    <button
                      type="button"
                      aria-current={open || undefined}
                      className="flex w-full min-w-0 cursor-pointer flex-col rounded-sm text-left leading-tight focus-ring"
                    >
                      <span className="flex w-full min-w-0 items-center gap-1.5 text-text-primary">
                        <span className="truncate" title={rec.startTimeUnknown ? t("dateUnknownHint") : undefined}>
                          {rec.customName ?? date}
                        </span>
                        {rec.favorite && (
                          <Star size={12} role="img" aria-label={t("favorite")} className="shrink-0 fill-current text-accent-primary" />
                        )}
                      </span>
                      {second && <span className="w-full truncate text-2xs text-text-tertiary">{second}</span>}
                    </button>
                  </td>
                  {!compact && (
                    <td className="px-3 py-2 text-text-primary">
                      <div className="flex min-w-0 flex-col leading-tight">
                        <span className="inline-flex items-center gap-1">
                          {rec.droneName}
                          {rec.source === "dataflash" && (
                            <HardDrive size={11} role="img" className="text-text-tertiary" aria-label={t("importedFromDataflash")} />
                          )}
                        </span>
                        {place && (
                          <span className="max-w-60 truncate text-2xs text-text-tertiary" title={rec.takeoffPlaceName}>
                            {place}
                          </span>
                        )}
                      </div>
                    </td>
                  )}
                  {compact ? (
                    <td className="px-3 py-2 text-right">
                      <FlightStatusBadge status={rec.status} size="sm" />
                      <div className="mt-0.5 font-mono text-2xs text-text-tertiary tabular-nums">
                        <FlightDuration record={rec} />
                      </div>
                    </td>
                  ) : (
                    <>
                      <td className={NUMBER_CELL}><FlightDuration record={rec} /></td>
                      <td className={NUMBER_CELL}>{fmt.distance(rec.distance)}</td>
                      <td className={NUMBER_CELL}>{fmt.altitude(rec.maxAlt)}</td>
                      <td className={NUMBER_CELL}>{rec.batteryUsed !== undefined ? `${rec.batteryUsed}%` : "—"}</td>
                      <td className="px-3 py-2"><FlightStatusBadge status={rec.status} size="sm" /></td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {bulkBar}

      <div className="flex items-center justify-between px-3 py-1.5 border-t border-border-default shrink-0">
        <span className="text-2xs text-text-tertiary tabular-nums">
          {t("recordsPageInfo", { from, to, total: records.length })}
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} icon={<ChevronLeft size={14} />}>
            {t("prev")}
          </Button>
          <Button variant="ghost" size="sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)} icon={<ChevronRight size={14} />}>
            {t("next")}
          </Button>
        </div>
      </div>
    </div>
  );
}

const NUMBER_CELL = "px-3 py-2 text-right font-mono text-text-primary tabular-nums";
