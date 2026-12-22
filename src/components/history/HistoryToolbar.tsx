"use client";

/**
 * @module history/HistoryToolbar
 * @description One row over the flight list: search and the three filters used
 * most, the rest behind "More filters", and everything that brings data in or
 * takes it out behind the Import menu.
 * @license GPL-3.0-only
 */

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  Activity, Archive, BarChart3, Download, FolderInput, HardDrive, Image as ImageIcon, SlidersHorizontal, Trash2, Upload, X,
} from "lucide-react";
import type { UseLogFilterResult } from "@/components/flight-logs/LogFilter";
import { RestoreBackupDialog } from "@/components/shared/RestoreBackupDialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { exportBackup } from "@/lib/backup/exporter";
import { exportFlightRecordsAsCsv } from "@/lib/csv-export";
import { formatErrorMessage } from "@/lib/utils";
import { ComplianceAlertBell } from "./ComplianceAlertBell";
import { LogBrowser } from "./dataflash/LogBrowser";
import { ImportLogModal } from "./import/ImportLogModal";
import { MediaUploader } from "./media/MediaUploader";

export type DatePreset = "all" | "today" | "7d" | "30d" | "month";
const DATE_PRESETS: readonly DatePreset[] = ["all", "today", "7d", "30d", "month"];

/** The range option shown while the From / To dates are in use. */
const CUSTOM_RANGE = "custom";

interface HistoryToolbarProps {
  filter: UseLogFilterResult;
  trashCount: number;
  onEmptyTrash: () => void;
}

export function HistoryToolbar({ filter, trashCount, onEmptyTrash }: HistoryToolbarProps) {
  const t = useTranslations("history");
  const { toast } = useToast();
  const [dialog, setDialog] = useState<"onboard" | "files" | "media" | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const customRange = Boolean(filter.dateFrom || filter.dateTo);
  const moreCount = Number(customRange) + Number(filter.favoritesOnly);
  const filtered =
    moreCount > 0 || filter.search !== "" || filter.datePreset !== "all" || filter.status !== "all" ||
    filter.droneFilter !== "all";

  const rangeOptions = useMemo(() => [
    { value: "all", label: t("presetAll") },
    { value: "today", label: t("presetToday") },
    { value: "7d", label: t("preset7d") },
    { value: "30d", label: t("preset30d") },
    { value: "month", label: t("presetMonth") },
    { value: CUSTOM_RANGE, label: t("presetCustom") },
  ], [t]);
  const statusOptions = useMemo(() => [
    { value: "all", label: t("allStatuses") },
    { value: "in_progress", label: t("inProgress") },
    { value: "completed", label: t("completed") },
    { value: "aborted", label: t("aborted") },
    { value: "emergency", label: t("emergency") },
  ], [t]);
  const sortOptions = useMemo(() => [
    { value: "date-desc", label: t("newest") },
    { value: "date-asc", label: t("oldest") },
    { value: "duration-desc", label: t("longest") },
    { value: "distance-desc", label: t("farthest") },
  ], [t]);

  const pickRange = (value: string) => {
    const preset = DATE_PRESETS.find((p) => p === value);
    if (preset) filter.handleSetDatePreset(preset);
    else setMoreOpen(true);
  };

  const backUp = (includeRecordings: boolean) =>
    exportBackup({ includeRecordings }).catch((err: unknown) =>
      toast(t("backupFailed", { error: formatErrorMessage(err) }), "error"),
    );

  const runImportAction = (id: string) => {
    switch (id) {
      case "onboard":
      case "files":
      case "media":
        setDialog(id);
        break;
      case "backup":
        void backUp(false);
        break;
      case "backup-telemetry":
        void backUp(true);
        break;
      case "restore":
        backupInputRef.current?.click();
        break;
    }
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border-default px-4 py-2">
      <div className="min-w-40 max-w-80 flex-1">
        <Input
          type="search"
          aria-label={t("search")}
          value={filter.search}
          onChange={(e) => filter.setSearch(e.target.value)}
          placeholder={t("searchPlaceholder")}
          data-history-search=""
        />
      </div>
      <Select
        ariaLabel={t("datePresetLabel")}
        options={rangeOptions}
        value={customRange ? CUSTOM_RANGE : filter.datePreset}
        onChange={pickRange}
      />
      <Select ariaLabel={t("statusLabel")} options={statusOptions} value={filter.status} onChange={filter.setStatus} />
      <Select
        ariaLabel={t("droneLabel")}
        options={[{ value: "all", label: t("allDrones") }, ...filter.droneNames]}
        value={filter.droneFilter}
        onChange={filter.setDroneFilter}
      />
      <Button
        ref={moreRef}
        variant="secondary"
        icon={<SlidersHorizontal size={14} />}
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        onClick={() => setMoreOpen((v) => !v)}
      >
        {moreCount > 0 ? t("moreFiltersCount", { count: moreCount }) : t("moreFilters")}
      </Button>
      <Popover
        anchorRef={moreRef}
        open={moreOpen}
        onOpenChange={setMoreOpen}
        ariaLabel={t("moreFilters")}
        className="w-80"
      >
        <div className="flex flex-col gap-3 p-3">
          <div className="grid grid-cols-2 gap-2">
            <Input label={t("from")} type="date" value={filter.dateFrom} onChange={(e) => filter.handleSetDateFrom(e.target.value)} />
            <Input label={t("to")} type="date" value={filter.dateTo} onChange={(e) => filter.handleSetDateTo(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-text-secondary">{t("sortLabel")}</span>
            <SegmentedControl
              ariaLabel={t("sortLabel")}
              options={sortOptions}
              value={filter.sort}
              onChange={filter.handleSortSelect}
              stretch
            />
          </div>
          <Toggle label={t("favoritesOnly")} checked={filter.favoritesOnly} onChange={filter.setFavoritesOnly} />
        </div>
      </Popover>
      {filtered && (
        <Button variant="ghost" icon={<X size={14} />} onClick={filter.handleReset}>
          {t("reset")}
        </Button>
      )}

      <div className="ml-auto flex items-center gap-2">
        {filter.showTrash && trashCount > 0 && (
          <Button variant="danger" onClick={onEmptyTrash}>
            {t("emptyTrashTitle")}
          </Button>
        )}
        <Button
          variant={filter.showTrash ? "primary" : "ghost"}
          size={filter.showTrash ? "md" : "icon"}
          icon={<Trash2 size={14} />}
          aria-pressed={filter.showTrash}
          aria-label={t("trashCount", { count: trashCount })}
          title={t("trashCount", { count: trashCount })}
          onClick={() => filter.setShowTrash(!filter.showTrash)}
        >
          {filter.showTrash && t("trashCount", { count: trashCount })}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          icon={<Download size={14} />}
          aria-label={t("exportCsv")}
          title={t("exportCsv")}
          disabled={filter.filteredRecords.length === 0}
          onClick={() => exportFlightRecordsAsCsv(filter.filteredRecords)}
        />
        <Link
          href="/flight-logs/reports"
          className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-xs font-medium text-text-secondary transition-colors duration-press hover:bg-bg-tertiary hover:text-text-primary focus-ring"
        >
          <BarChart3 size={14} aria-hidden />
          {t("reportsTitle")}
        </Link>
        <ComplianceAlertBell />
        <DropdownMenu
          align="right"
          trigger={<Button icon={<Upload size={14} />}>{t("importBtn")}</Button>}
          onSelect={runImportAction}
          items={[
            { id: "files", label: t("importLogs"), icon: <Upload size={14} /> },
            { id: "onboard", label: t("onboardLogs"), icon: <HardDrive size={14} /> },
            { id: "media", label: t("mediaBtnTitle"), icon: <ImageIcon size={14} /> },
            { id: "divider", label: "", divider: true },
            { id: "backup", label: t("backupExport"), icon: <Archive size={14} /> },
            { id: "backup-telemetry", label: t("backupWithTelemetry"), icon: <Activity size={14} />, title: t("backupWithTelemetryTitle") },
            { id: "restore", label: t("backupRestore"), icon: <FolderInput size={14} /> },
          ]}
        />
      </div>

      <input
        ref={backupInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => {
          setRestoreFile(e.target.files?.[0] ?? null);
          // The same file can be picked again after a cancel.
          e.target.value = "";
        }}
      />
      <RestoreBackupDialog file={restoreFile} onClose={() => setRestoreFile(null)} />
      <LogBrowser open={dialog === "onboard"} onClose={() => setDialog(null)} />
      <ImportLogModal open={dialog === "files"} onClose={() => setDialog(null)} />
      <MediaUploader open={dialog === "media"} onClose={() => setDialog(null)} />
    </div>
  );
}
