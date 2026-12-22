"use client";

/**
 * @module history/HistoryBulkActions
 * @description Row above the list's pagination while flights are selected.
 * Export, compare and delete are buttons; everything else is in the More menu.
 * Every action applies to the selected rows the table shows, never to rows a
 * filter hides. In the trash view Delete becomes Restore and Delete
 * permanently.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import {
  ArchiveRestore, Download, FileType, GitCompare, Map, MoreHorizontal, Star, StarOff, Trash2, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { exportFlightRecordsAsCsv } from "@/lib/csv-export";
import { useHistoryStore, type HistoryStore } from "@/stores/history-store";
import type { FlightRecord } from "@/lib/types";
import { BulkExportModal } from "./compliance/BulkExportModal";
import { FleetCoverageModal } from "./maps/FleetCoverageModal";

// Charts load with the first comparison, not with the flight list.
const CompareModal = dynamic(() => import("./compare/CompareModal").then((m) => m.CompareModal), { ssr: false });

/** The most flights one comparison can tell apart. */
const MAX_COMPARED = 5;

interface HistoryBulkActionsProps {
  records: FlightRecord[];
  selectedIds: Set<string>;
  onClearSelection: () => void;
  /** Replace the table selection, e.g. with the flights a coverage search matched. */
  onSelect: (ids: Set<string>) => void;
  /** The table is showing the trash: offer Restore and Delete permanently. */
  trashMode: boolean;
}

/** A button whose label gives way to its icon while the list is narrow. */
function BarButton({
  label,
  icon,
  danger = false,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <Button variant={danger ? "danger" : "secondary"} size="sm" icon={icon} aria-label={label} title={label} onClick={onClick}>
      <span className="hidden @min-[640px]:inline">{label}</span>
    </Button>
  );
}

export function HistoryBulkActions({
  records,
  selectedIds,
  onClearSelection,
  onSelect,
  trashMode,
}: HistoryBulkActionsProps) {
  const t = useTranslations("history");
  const [dialog, setDialog] = useState<"logbook" | "compare" | "fleet" | null>(null);
  // Which destructive action is waiting on its confirmation, if any.
  const [pendingConfirm, setPendingConfirm] = useState<"trash" | "purge" | null>(null);

  const selected = records.filter((r) => selectedIds.has(r.id));
  if (selected.length === 0) {
    // The rows a confirmation was about are gone; it must not reopen for others.
    if (pendingConfirm !== null) setPendingConfirm(null);
    return null;
  }
  const canCompare = selected.length >= 2 && selected.length <= MAX_COMPARED;

  const forEachSelected = (act: (store: HistoryStore, id: string) => void) => {
    const store = useHistoryStore.getState();
    for (const { id } of selected) act(store, id);
    void store.persistToIDB();
  };

  const runMenuAction = (id: string) => {
    if (id === "logbook" || id === "fleet") setDialog(id);
    else forEachSelected((store, rec) => store.updateRecord(rec, { favorite: id === "favorite" }));
  };

  const purge = pendingConfirm === "purge";
  const confirmLabel = purge ? t("deletePermanently") : t("moveToTrashTitle");
  const closeDialog = () => setDialog(null);

  return (
    <div className="@container shrink-0 border-t border-border-default bg-bg-tertiary/50">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <span className="mr-auto truncate text-xs text-text-primary">{t("selected", { count: selected.length })}</span>
        {canCompare && (
          <BarButton label={t("compare")} icon={<GitCompare size={14} />} onClick={() => setDialog("compare")} />
        )}
        <BarButton label={t("exportBtn")} icon={<Download size={14} />} onClick={() => exportFlightRecordsAsCsv(selected)} />
        {trashMode ? (
          <>
            <BarButton
              label={t("restore")}
              icon={<ArchiveRestore size={14} />}
              onClick={() => {
                forEachSelected((store, id) => store.restoreRecord(id));
                onClearSelection();
              }}
            />
            <BarButton label={t("deletePermanently")} icon={<Trash2 size={14} />} danger onClick={() => setPendingConfirm("purge")} />
          </>
        ) : (
          <BarButton label={t("delete")} icon={<Trash2 size={14} />} danger onClick={() => setPendingConfirm("trash")} />
        )}
        <DropdownMenu
          align="right"
          trigger={<Button variant="ghost" size="sm" icon={<MoreHorizontal size={14} />} aria-label={t("moreActions")} title={t("moreActions")} />}
          onSelect={runMenuAction}
          items={[
            { id: "logbook", label: t("complianceLogbook"), icon: <FileType size={14} /> },
            { id: "fleet", label: t("fleetCoverage"), icon: <Map size={14} /> },
            { id: "favorite", label: t("favorite"), icon: <Star size={14} /> },
            { id: "unfavorite", label: t("unfavorite"), icon: <StarOff size={14} /> },
          ]}
        />
        <Button variant="ghost" size="sm" icon={<X size={14} />} aria-label={t("clear")} title={t("clear")} onClick={onClearSelection} />
      </div>

      <BulkExportModal open={dialog === "logbook"} records={selected} onClose={closeDialog} />
      {dialog === "compare" && canCompare && <CompareModal records={selected} onClose={closeDialog} />}
      <FleetCoverageModal
        open={dialog === "fleet"}
        records={records}
        onClose={closeDialog}
        // A drawn search area selects the flights it matched, so the table
        // shows them and every bulk action applies to them. Clearing the area
        // keeps the selection (an empty one would close this bar and the map).
        onPolygonFilter={(ids) => {
          if (ids.size > 0) onSelect(ids);
        }}
      />

      <ConfirmDialog
        open={pendingConfirm !== null}
        variant="danger"
        title={confirmLabel}
        message={t(purge ? "deletePermanentlyConfirm" : "moveToTrashConfirm", { count: selected.length })}
        confirmLabel={confirmLabel}
        onConfirm={() => {
          forEachSelected((store, id) => (purge ? store.permanentlyDelete(id) : store.removeRecord(id)));
          setPendingConfirm(null);
          onClearSelection();
        }}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
