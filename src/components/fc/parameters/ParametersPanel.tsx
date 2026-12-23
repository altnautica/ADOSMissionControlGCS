"use client";

/**
 * The raw parameter grid: every parameter on the vehicle, uncurated.
 *
 * It writes through the same contract as the configuration pages: the armed
 * confirmation, the unsaved-change guard and the pending-write and reboot
 * records. It keeps its own loader because it downloads the whole parameter
 * set in one streamed pass instead of a fixed list of names.
 *
 * @module fc/parameters/ParametersPanel
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useState, useCallback, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { ParameterGrid } from "./ParameterGrid";
import { WriteConfirmDialog } from "../shared/WriteConfirmDialog";
import { RebootFcDialog } from "../shared/RebootFcButton";
import { ParameterSearchFilter } from "./ParameterSearchFilter";
import { ParamCompare, type ParamCompareApplied } from "./ParamCompare";
import { ParamDefaultsDiff } from "./ParamDefaultsDiff";
import { FavoritesQuickAccess } from "./FavoritesQuickAccess";
import { guardLeave } from "@/stores/dirty-panels-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import { resolveParamDocContext, type ParamDocContext } from "@/lib/protocol/param-docs";
import { differsFromDefault } from "@/lib/protocol/param-defaults";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { FcPage } from "../workbench/FcPage";
import { EmptyNote, FillPage } from "../workbench/full-page";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";
import { useParameterEdits } from "./use-parameter-edits";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function getCategory(name: string): string {
  const idx = name.indexOf("_");
  if (idx === -1) return name;
  return name.slice(0, idx).replace(/\d+$/, "");
}

/** Debounce hook — returns debounced value after delay ms */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function ParametersPanel() {
  const t = useTranslations("parameters");
  const {
    parameters, metadata, defaults, loading, progress, error, downloadParams, applyWritten,
    modified, fcParamMap, saving, writeProgress, writeChanges,
    showRebootPrompt, setShowRebootPrompt,
    stage: handleModify, revert: handleRevert, writeStaged, resetToDefaults, reboot: handleReboot,
    exportMissionPlanner: handleExport, exportQgc: handleExportQgc,
  } = useParameterEdits();
  const [filter, setFilter] = useState("");
  const debouncedFilter = useDebouncedValue(filter, 150);
  const [category, setCategory] = useState<string | null>(null);
  const [showModifiedOnly, setShowModifiedOnly] = useState(false);
  const [showNonDefault, setShowNonDefault] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);
  const [showWriteConfirm, setShowWriteConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [showDefaultsDiff, setShowDefaultsDiff] = useState(false);
  const columnVisibility = useSettingsStore((s) => s.paramColumns);
  const favoriteParams = useSettingsStore((s) => s.favoriteParams);
  const pendingParamSearch = useUiStore((s) => s.pendingParamSearch);
  const setPendingParamSearch = useUiStore((s) => s.setPendingParamSearch);
  // Subscribe to selected drone vehicleInfo so docs links update when connect/select changes.
  // vehicleInfo is replaced on connect; also depend on selectedDroneId so selection swaps update.
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const vehicleInfo = useDroneManager((s) => {
    const id = s.selectedDroneId;
    if (!id) return null;
    return s.drones.get(id)?.vehicleInfo ?? null;
  });

  const selectedProtocol = useDroneManager((s) => {
    const id = s.selectedDroneId;
    if (!id) return null;
    return s.drones.get(id)?.protocol ?? null;
  });

  // Gates the one control here that is unsafe in flight, a factory reset of
  // every parameter; single writes stay allowed behind the armed confirmation.
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  useUnsavedGuard({
    panelId: "parameters",
    count: modified.size,
    saving,
    save: writeStaged,
    discard: handleRevert,
  });

  const docContext = useMemo((): ParamDocContext | null => {
    if (!vehicleInfo) return null;
    return resolveParamDocContext(
      vehicleInfo.firmwareType,
      vehicleInfo.firmwareVersionString,
      vehicleInfo.vehicleClass,
    );
  }, [vehicleInfo, selectedDroneId]);

  // The palette passes an exact name: filter to it and focus that row.
  const [focusParam, setFocusParam] = useState<string | null>(null);
  // Counts palette jumps, so a repeat jump to the same name refocuses its row.
  const [focusRequest, setFocusRequest] = useState(0);
  // Editing the filter ends the palette jump: the row stops being the target.
  const changeFilter = useCallback((next: string) => { setFilter(next); setFocusParam(null); }, []);
  useEffect(() => {
    if (pendingParamSearch) {
      setFilter(pendingParamSearch); setCategory(null);
      setShowModifiedOnly(false); setShowFavorites(false); setShowNonDefault(false);
      setFocusParam(pendingParamSearch);
      setFocusRequest((n) => n + 1);
      setPendingParamSearch(null);
    }
  }, [pendingParamSearch, setPendingParamSearch]);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of parameters) { const cat = getCategory(p.name); map.set(cat, (map.get(cat) || 0) + 1); }
    return Array.from(map.entries()).sort(([a], [b]) => collator.compare(a, b));
  }, [parameters]);

  const filteredParams = useMemo(() => {
    let result = parameters;
    if (category) result = result.filter((p) => getCategory(p.name) === category);
    if (showNonDefault && defaults) {
      result = result.filter((p) => {
        const defaultValue = p.text === undefined ? defaults.get(p.name) : undefined;
        return defaultValue !== undefined && differsFromDefault(modified.get(p.name) ?? p.value, defaultValue);
      });
    }
    if (showFavorites) result = result.filter((p) => favoriteParams.includes(p.name));
    return result;
  }, [parameters, category, showNonDefault, showFavorites, favoriteParams, modified, defaults]);

  const handleSave = useCallback(() => {
    if (modified.size > 0) setShowWriteConfirm(true);
  }, [modified]);

  const doWrite = useCallback(async () => {
    setShowWriteConfirm(false);
    await writeStaged();
  }, [writeStaged]);

  const handleResetConfirm = useCallback(async () => {
    setShowResetConfirm(false);
    await resetToDefaults();
  }, [resetToDefaults]);

  // Close the compare view only when all of it landed, so the failures stay in
  // front of the operator. What landed shows at once; reading the vehicle again
  // drops staged edits, so it asks about them first.
  const handleCompareApplied = useCallback(({ protocol, written, allLanded, rebootRequired }: ParamCompareApplied) => {
    if (allLanded) setShowCompare(false);
    if (rebootRequired) setShowRebootPrompt(true);
    applyWritten(protocol, written);
    guardLeave(() => void downloadParams());
  }, [applyWritten, downloadParams, setShowRebootPrompt]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <FcPage
        id="parameters"
        title={t("title")}
        help={t("help")}
        loading={loading}
        error={error}
        onRefresh={selectedProtocol ? downloadParams : undefined}
        actions={
          <span className="flex gap-3 text-xs tabular-nums text-text-tertiary">
            {parameters.length > 0 && <span>{t("totalParams", { count: parameters.length })}</span>}
            {modified.size > 0 && <span className="text-status-warning">{t("modifiedCount", { count: modified.size })}</span>}
          </span>
        }
      >
        <FillPage>
          <ParameterSearchFilter filter={filter} onFilterChange={changeFilter}
            showModifiedOnly={showModifiedOnly} onToggleModified={() => setShowModifiedOnly(!showModifiedOnly)}
            showNonDefault={showNonDefault && defaults !== null} onToggleNonDefault={() => setShowNonDefault(!showNonDefault)} defaultsKnown={defaults !== null}
            showFavorites={showFavorites} onToggleFavorites={() => setShowFavorites(!showFavorites)}
            paramCount={parameters.length} modifiedCount={modified.size}
            loading={loading} saving={saving} progress={progress} writeProgress={writeProgress}
            onExport={handleExport} onExportQgc={handleExportQgc} onCompare={() => setShowCompare(true)}
            onDefaultsDiff={() => setShowDefaultsDiff(true)}
            onRevert={handleRevert} onResetDefaults={() => setShowResetConfirm(true)}
            resetBlocked={isHardBlocked} resetBlockedReason={hardBlockMessage}
            onSave={handleSave} />
          {!loading && parameters.length === 0 ? (
            <EmptyNote action={<Button variant="secondary" icon={<RefreshCw size={14} aria-hidden />} onClick={downloadParams}>{t("downloadFromFc")}</Button>}>
              {t("noParamsLoaded")}
            </EmptyNote>
          ) : (
            <div className="flex min-h-0 flex-1 overflow-hidden rounded-lg border border-border-default bg-bg-secondary">
              {parameters.length > 0 && (
                <nav aria-label={t("categories")} className="flex w-44 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border-default p-1.5">
                  {[[null, parameters.length] as const, ...categories].map(([name, count]) => (
                    <button
                      key={name ?? ""}
                      type="button"
                      aria-current={category === name || undefined}
                      onClick={() => setCategory(name)}
                      className={cn(
                        "flex min-h-7 cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors duration-press focus-ring",
                        category === name ? "bg-bg-tertiary text-text-primary" : "text-text-secondary hover:bg-bg-tertiary hover:text-text-primary",
                      )}
                    >
                      <span className="truncate">{name ?? t("all")}</span>
                      <span className="tabular-nums text-text-tertiary">{count}</span>
                    </button>
                  ))}
                </nav>
              )}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                {favoriteParams.length > 0 && !showFavorites && (
                  <FavoritesQuickAccess parameters={parameters} favoriteParams={favoriteParams}
                    modified={modified} onModify={handleModify} metadata={metadata} defaults={defaults} columnVisibility={columnVisibility} />
                )}
                <ParameterGrid parameters={filteredParams} modified={modified} onModify={handleModify}
                  filter={debouncedFilter} showModifiedOnly={showModifiedOnly} metadata={metadata} defaults={defaults} columnVisibility={columnVisibility}
                  docContext={docContext} docsLinkLabel={t("docsLink")} focusParam={focusParam} focusRequest={focusRequest} />
              </div>
            </div>
          )}
        </FillPage>
      </FcPage>

      <WriteConfirmDialog open={showWriteConfirm} onCancel={() => setShowWriteConfirm(false)} onConfirm={doWrite} changes={writeChanges} metadata={metadata} />
      <ConfirmDialog open={showResetConfirm} onCancel={() => setShowResetConfirm(false)} onConfirm={handleResetConfirm}
        title={t("resetTitle")} message={t("resetMessage")}
        confirmLabel={t("resetConfirmLabel")} variant="danger" />
      <Modal open={showCompare} onClose={() => setShowCompare(false)} title={t("compareTitle")} className="max-w-3xl">
        <ParamCompare fcParams={fcParamMap} metadata={metadata} onApplied={handleCompareApplied} />
      </Modal>
      <Modal open={showDefaultsDiff} onClose={() => setShowDefaultsDiff(false)} title={t("compareDefaults")} className="max-w-3xl">
        <ParamDefaultsDiff parameters={parameters} modified={modified} defaults={defaults} />
      </Modal>
      <RebootFcDialog open={showRebootPrompt} onCancel={() => setShowRebootPrompt(false)}
        onReboot={handleReboot}
        title={t("rebootTitle")} message={t("rebootMessage")}
        confirmLabel={t("rebootConfirmLabel")} variant="primary" />
    </div>
  );
}
