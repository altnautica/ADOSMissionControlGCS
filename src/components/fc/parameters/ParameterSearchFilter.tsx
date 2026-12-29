"use client";

/**
 * Search, filters and the change/file actions for the raw parameter grid.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Download, Filter, GitCompareArrows, PenLine, RotateCcw, RotateCw, Search, Star, Zap } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Meter } from "@/components/ui/meter";
import { ColumnVisibilityToggle } from "../shared/ColumnVisibilityToggle";

const percent = ({ current, total }: { current: number; total: number }) => Math.min(100, (current / total) * 100);

interface ParameterSearchFilterProps {
  filter: string;
  onFilterChange: (filter: string) => void;
  showModifiedOnly: boolean;
  onToggleModified: () => void;
  showNonDefault: boolean;
  onToggleNonDefault: () => void;
  /** False while the vehicle's defaults are unknown: the filter cannot run. */
  defaultsKnown: boolean;
  showFavorites: boolean;
  onToggleFavorites: () => void;
  paramCount: number;
  modifiedCount: number;
  loading: boolean;
  /** Not every parameter arrived, so a file of them is not a backup. */
  partial: boolean;
  saving: boolean;
  progress: { current: number; total: number };
  writeProgress: { current: number; total: number };
  onExport: () => void;
  onExportQgc?: () => void;
  onCompare: () => void;
  onDefaultsDiff: () => void;
  onRevert: () => void;
  /** Left out where the firmware has no such command. */
  onResetDefaults?: () => void;
  /**
   * True while a factory reset of every parameter is unsafe (armed + connected).
   * The individual writes stay available behind the armed confirmation; wiping
   * the whole parameter set in flight does not.
   */
  resetBlocked?: boolean;
  resetBlockedReason?: string;
  onSave: () => void;
}

export function ParameterSearchFilter({
  filter,
  onFilterChange,
  showModifiedOnly,
  onToggleModified,
  showNonDefault,
  onToggleNonDefault,
  defaultsKnown,
  showFavorites,
  onToggleFavorites,
  paramCount,
  modifiedCount,
  loading,
  partial,
  saving,
  progress,
  writeProgress,
  onExport,
  onExportQgc,
  onCompare,
  onDefaultsDiff,
  onRevert,
  onResetDefaults,
  resetBlocked,
  resetBlockedReason,
  onSave,
}: ParameterSearchFilterProps) {
  const tr = useTranslations("fcPanels.parameterSearchFilter");
  const tShared = useTranslations("fcShared");
  const t = useTranslations("parameters");
  const tDiff = useTranslations("fcPanels.paramDefaultsDiff");
  /** The export that waits for an answer about a list that is not whole. */
  const [asked, setAsked] = useState<{ write: () => void } | null>(null);
  const save = (write: () => void) => (partial ? setAsked({ write }) : write());
  return (
    <>
      <ConfirmDialog
        open={asked !== null}
        title={t("partialExportTitle")}
        message={t("partialExportMessage")}
        confirmLabel={tr("export")}
        onCancel={() => setAsked(null)}
        onConfirm={() => {
          asked?.write();
          setAsked(null);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-52 flex-1">
          <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input
            type="text"
            aria-label={tr("searchParameters")}
            value={filter}
            onChange={(e) => onFilterChange(e.target.value)}
            placeholder={tr("searchParameters")}
            className="h-8 w-full rounded-md border border-border-default bg-bg-tertiary pl-7 pr-2 text-xs text-text-primary focus-ring placeholder:text-text-tertiary"
          />
        </label>
        <Button variant={showModifiedOnly ? "primary" : "ghost"} size="sm" aria-pressed={showModifiedOnly} icon={<Filter size={14} />} onClick={onToggleModified} title={tr("showOnlyParametersYouVe")}>
          {tr("modified")}
        </Button>
        <Button
          variant={showNonDefault ? "primary" : "ghost"}
          size="sm"
          aria-pressed={showNonDefault}
          icon={<Zap size={14} />}
          onClick={onToggleNonDefault}
          disabled={!defaultsKnown}
          title={defaultsKnown ? tr("showParametersThatDifferFrom") : t("defaultsUnknown")}
        >
          {tr("nonDefault")}
        </Button>
        {!defaultsKnown && paramCount > 0 && !loading && <span className="text-2xs text-text-tertiary">{tDiff("unknown")}</span>}
        {showNonDefault && <Button variant="ghost" size="sm" onClick={onDefaultsDiff} title={tr("openDetailedDiffViewComparing")}>{tr("viewDiff")}</Button>}
        <Button variant={showFavorites ? "primary" : "ghost"} size="sm" aria-pressed={showFavorites} icon={<Star size={14} />} onClick={onToggleFavorites} title={tr("showOnlyStarredParameters")}>
          {tr("favorites")}
        </Button>
        <ColumnVisibilityToggle />
        <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={() => save(onExport)} disabled={paramCount === 0 || loading} title={tr("downloadAllParametersAsA")}>{tr("export")}</Button>
        {onExportQgc && (
          <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={() => save(onExportQgc)} disabled={paramCount === 0 || loading} title={tr("downloadAllParametersAsA2")}>{tr("exportQGC")}</Button>
        )}
        <Button variant="secondary" size="sm" icon={<GitCompareArrows size={14} />} onClick={onCompare} disabled={paramCount === 0 || loading} title={tr("loadAParamOrParams")}>{tr("compare")}</Button>
        {onResetDefaults && (
          <Button variant="ghost" size="sm" icon={<RotateCw size={14} />} onClick={onResetDefaults} disabled={paramCount === 0 || saving || resetBlocked === true} title={(resetBlocked && resetBlockedReason) || t("resetAllHint")}>
            {tr("resetToDefault")}
          </Button>
        )}
        <div className="ml-auto flex shrink-0 gap-2">
          <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={onRevert} disabled={modifiedCount === 0} title={tr("discardAllUnsavedChangesDoes")}>{tr("revert")}</Button>
          <Button variant="primary" size="sm" icon={<PenLine size={14} />} onClick={onSave} disabled={modifiedCount === 0 || loading} loading={saving} title={tShared("writeToFcHint")}>
            {tShared("writeToFcCount", { n: modifiedCount })}
          </Button>
        </div>
      </div>

      {loading && (
        <Meter badWhen="none" label={t("downloading", { done: progress.current, total: progress.total || "…" })} value={progress.total > 0 ? percent(progress) : null} />
      )}
      {saving && writeProgress.total > 0 && (
        <Meter badWhen="none" label={tShared("writingProgress", { current: writeProgress.current, total: writeProgress.total })} value={percent(writeProgress)} />
      )}
    </>
  );
}
