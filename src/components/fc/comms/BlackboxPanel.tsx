"use client";

import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PanelHeader } from "../shared/PanelHeader";
import { ParamSelect } from "../shared/ParamEnumSelect";
import { ParamNumberField } from "../shared/ParamNumberInput";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { Database, Download, Trash2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  blackboxParamNames, DEVICE_OPTIONS, RATE_PRESETS,
  formatBytes, type DataflashSummary,
} from "./blackbox-constants";
import { downloadBlob } from "@/lib/download";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

export function BlackboxPanel() {
  const ol = useOptionLabels();
  const tr = useTranslations("fcPanels.blackboxPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const { toast } = useToast();
  const t = useTranslations("fcToasts.comms");
  const scrollRef = usePanelScroll("blackbox");
  const [erasing, setErasing] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const [flashInfo, setFlashInfo] = useState<DataflashSummary | null>(null);
  const [flashLoading, setFlashLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);

  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded,
    refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames: blackboxParamNames, panelId: "blackbox" });
  const { saving, save: handleSave, flashing, flash: handleFlash } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const deviceType = Number(params.get("BF_BLACKBOX_DEVICE") ?? 0);
  const rateNum = params.get("BF_BLACKBOX_RATE_NUM");
  const rateDenom = params.get("BF_BLACKBOX_RATE_DENOM");
  const rateText = rateNum === undefined || rateDenom === undefined ? "—"
    : `${rateNum}/${rateDenom} = ${rateDenom === 0 ? 100 : Math.round((rateNum / rateDenom) * 100)}% of PID loop`;
  const usagePercent = useMemo(() => (!flashInfo || flashInfo.totalSize === 0) ? 0 : Math.round((flashInfo.usedSize / flashInfo.totalSize) * 100), [flashInfo]);

  const [flashUnsupported, setFlashUnsupported] = useState(false);

  const loadFlashInfo = useCallback(async () => {
    const protocol = selectedProtocol;
    if (!protocol || !protocol.isConnected) return;
    if (!protocol.facets.msp) {
      setFlashUnsupported(true);
      setFlashInfo(null);
      return;
    }
    setFlashUnsupported(false);
    setFlashLoading(true);
    try {
      setFlashInfo(await protocol.facets.msp.getDataflashSummary());
    } catch { setFlashInfo(null); }
    finally { setFlashLoading(false); }
  }, [selectedProtocol]);

  useEffect(() => { if (hasLoaded && (deviceType === 1 || deviceType === 2)) loadFlashInfo(); }, [hasLoaded, deviceType, loadFlashInfo]);

  async function handleDownload() {
    const protocol = selectedProtocol;
    if (!protocol || !protocol.isConnected) { toast(t("notConnected"), "error"); return; }
    if (!protocol.facets.msp) { toast(t("blackboxDownloadUnavailable"), "error"); return; }
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const data = await protocol.facets.msp.downloadBlackbox((p) => setDownloadProgress(p.percentComplete));
      if (data.length === 0) { toast(t("blackboxEmpty"), "warning"); return; }
      // Copy into a fresh ArrayBuffer-backed view so the Blob part is typed
      // Uint8Array<ArrayBuffer> (not the adapter's ArrayBufferLike return).
      const blob = new Blob([new Uint8Array(data)], { type: "application/octet-stream" });
      downloadBlob(blob, `blackbox-${Date.now()}.bbl`);
      toast(t("blackboxDownloaded", { size: formatBytes(data.length) }), "success");
    } catch (err) {
      toast(t("blackboxDownloadFailed", { error: err instanceof Error ? err.message : t("unknownError") }), "error");
    } finally {
      setDownloading(false);
    }
  }

  async function handleErase() {
    setConfirmErase(false);
    const protocol = selectedProtocol;
    if (!protocol || !protocol.isConnected) { toast(t("notConnected"), "error"); return; }
    if (!protocol.facets.msp) { toast(t("blackboxEraseUnavailable"), "error"); return; }
    setErasing(true);
    try {
      await protocol.facets.msp.eraseDataflash();
      toast(t("blackboxErased"), "success");
      setFlashInfo((prev) => prev ? { ...prev, usedSize: 0 } : null);
    } catch { toast(t("blackboxEraseFailed"), "error"); }
    finally { setErasing(false); }
  }

  function handleRatePreset(num: number, denom: number) { setLocalValue("BF_BLACKBOX_RATE_NUM", num); setLocalValue("BF_BLACKBOX_RATE_DENOM", denom); }

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("blackbox")} subtitle={tr("flightDataRecordingDeviceAnd")} icon={<Database size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded} onRead={refresh} connected={connected} error={error} />

        <FcSection icon={<Database size={14} />} title={tr("loggingDevice")}>
          <ParamSelect label={tr("device")} options={ol(DEVICE_OPTIONS)} value={params.get("BF_BLACKBOX_DEVICE")} loaded={hasLoaded} onChange={(v) => setLocalValue("BF_BLACKBOX_DEVICE", v)} />
        </FcSection>

        <FcSection icon={<Database size={14} />} title={tr("logRate")} actions={<span className="text-[10px] font-mono text-accent-primary ml-auto">{rateText}</span>}>
          <div className="grid grid-cols-2 gap-3">
            <ParamNumberField label={tr("numerator")} step="1" min="1" max="32" value={params.get("BF_BLACKBOX_RATE_NUM")} loaded={hasLoaded} onStage={(v) => setLocalValue("BF_BLACKBOX_RATE_NUM", v)} />
            <ParamNumberField label={tr("denominator")} step="1" min="1" max="32" value={params.get("BF_BLACKBOX_RATE_DENOM")} loaded={hasLoaded} onStage={(v) => setLocalValue("BF_BLACKBOX_RATE_DENOM", v)} />
          </div>
          <div className="flex flex-wrap gap-1.5 mt-1">
            {RATE_PRESETS.map((preset) => {
              const isActive = rateNum === preset.num && rateDenom === preset.denom;
              return (<button key={preset.label} type="button" onClick={() => handleRatePreset(preset.num, preset.denom)} className={cn("px-2 py-1 text-[10px] font-mono border transition-colors", isActive ? "bg-accent-primary/20 border-accent-primary text-accent-primary" : "bg-bg-tertiary border-border-default text-text-secondary hover:border-text-tertiary")}>{preset.label}</button>);
            })}
          </div>
        </FcSection>

        {deviceType > 0 && deviceType <= 2 && (
          <FcSection icon={<Database size={14} />} title={deviceType === 1 ? "Flash Storage" : "SD Card Storage"}>
            {flashLoading && (<div className="flex items-center gap-2 py-4"><Loader2 size={14} className="animate-spin text-accent-primary" /><span className="text-xs text-text-secondary">{tr("readingStorageInfo")}</span></div>)}
            {!flashLoading && flashInfo && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1"><span className="text-[10px] text-text-tertiary">Used: {formatBytes(flashInfo.usedSize)} / {formatBytes(flashInfo.totalSize)}</span><span className="text-[10px] font-mono text-text-secondary">{usagePercent}%</span></div>
                  <div className="h-3 bg-bg-tertiary overflow-hidden"><div className={cn("h-full transition-all", usagePercent > 90 ? "bg-status-error" : usagePercent > 70 ? "bg-status-warning" : "bg-accent-primary")} style={{ width: `${usagePercent}%` }} /></div>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <Button variant="secondary" size="sm" icon={<Download size={12} />} onClick={handleDownload} loading={downloading} disabled={flashInfo.usedSize === 0 || erasing}>{tr("downloadLogs")}</Button>
                  <Button variant="secondary" size="sm" icon={<Trash2 size={12} />} onClick={() => setConfirmErase(true)} loading={erasing} disabled={flashInfo.usedSize === 0 || downloading || isHardBlocked} title={isHardBlocked ? hardBlockMessage : undefined}>{tr("erase")}</Button>
                </div>
                {downloading && (
                  <div className="mt-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] text-text-tertiary">{tr("downloadingBlackboxLog")}</span>
                      <span className="text-[10px] font-mono text-accent-primary">{downloadProgress}%</span>
                    </div>
                    <div className="h-2 bg-bg-tertiary overflow-hidden">
                      <div className="h-full bg-accent-primary transition-all" style={{ width: `${downloadProgress}%` }} />
                    </div>
                  </div>
                )}
              </>
            )}
            {!flashLoading && !flashInfo && (
              <p className="text-[10px] text-text-tertiary">
                {flashUnsupported ? "This connection cannot read onboard log storage." : "Could not read storage info from the flight controller."}
              </p>
            )}
          </FcSection>
        )}

        <ConfirmDialog
          open={confirmErase}
          onConfirm={() => { void handleErase(); }}
          onCancel={() => setConfirmErase(false)}
          title={tr("eraseTitle")}
          message={tr("eraseMessage")}
          confirmLabel={tr("erase")}
          variant="danger"
        />

        <PanelSaveBar
          onSave={handleSave}
          saving={saving}
          saveDisabled={!hasDirty || !connected}
          showFlash={hasRamWrites}
          onFlash={handleFlash}
          flashing={flashing}
          showConnectHint={!connected}
          showUnsavedHint={hasDirty && connected}
        />
      </div>
    </div>
    </ArmedWarningBanner>
  );
}
