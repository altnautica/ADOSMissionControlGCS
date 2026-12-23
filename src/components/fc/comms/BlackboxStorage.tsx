"use client";

/**
 * @module fc/comms/BlackboxStorage
 * @description How full the flight controller's log storage is: the flash chip,
 * with the download and the erase, or the SD card.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useLinkRead } from "@/hooks/use-link-read";
import { downloadBlob } from "@/lib/download";
import type { SdCardSummary } from "@/lib/protocol/msp/msp-blackbox";
import { cn } from "@/lib/utils";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { formatBytes, type DataflashSummary } from "./blackbox-constants";

/** Log devices (`blackbox_device`, the same on Betaflight and iNav) whose storage the board can report. */
const FLASH_CHIP = 1;
const SD_CARD = 2;

export function BlackboxStorage({ device }: { device: number }) {
  const t = useTranslations("fcPanels.blackboxPanel");
  if (device === FLASH_CHIP) return <FlashChip />;
  if (device === SD_CARD) return <SdCard />;
  return <p className="text-xs text-text-secondary">{t("storageElsewhere")}</p>;
}

function UsedBar({ used, total }: { used: number; total: number }) {
  const t = useTranslations("fcPanels.blackboxPanel");
  const percent = total === 0 ? 0 : Math.round((used / total) * 100);
  return (
    <div>
      <div className="flex items-center justify-between mb-1"><span className="text-2xs text-text-tertiary">{t("storageUsed", { used: formatBytes(used), total: formatBytes(total) })}</span><span className="text-2xs font-mono text-text-secondary">{percent}%</span></div>
      <div className="h-3 overflow-hidden rounded-full bg-bg-tertiary"><div className={cn("h-full transition-[width]", percent > 90 ? "bg-status-error" : percent > 70 ? "bg-status-warning" : "bg-accent-primary")} style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

/** How full the card is. Its logs are read by taking it out, and the board cannot erase it. */
function SdCard() {
  const t = useTranslations("fcPanels.blackboxPanel");
  const protocol = useDroneManager(selectSelectedProtocol);
  const [card, setCard] = useState<SdCardSummary | "none" | "unread" | null>(null);
  useLinkRead(async ({ isCurrent }) => {
    const answer = await protocol?.facets.msp?.getSdCardSummary().then((summary) => summary ?? ("none" as const), () => "unread" as const);
    if (isCurrent()) setCard(answer ?? "unread");
  });
  if (card === null) return <p className="text-xs text-text-secondary">{t("readingStorageInfo")}</p>;
  if (card === "unread") return <p className="text-2xs text-text-tertiary">{t("storageUnreadable")}</p>;
  if (card === "none") return <p className="text-xs text-text-secondary">{t("sdNoSlot")}</p>;
  if (card.state !== "ready") return <p className={cn("text-xs", card.state === "fault" ? "text-status-error" : "text-text-secondary")}>{t(`sdState.${card.state}`)}</p>;
  return (
    <div className="flex flex-col gap-2">
      <UsedBar used={Math.max(0, card.totalBytes - card.freeBytes)} total={card.totalBytes} />
      <p className="text-2xs text-text-tertiary">{t("sdReadCard")}</p>
    </div>
  );
}

function FlashChip() {
  const tr = useTranslations("fcPanels.blackboxPanel");
  const t = useTranslations("fcToasts.comms");
  const { toast } = useToast();
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const [erasing, setErasing] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const [flashInfo, setFlashInfo] = useState<DataflashSummary | null>(null);
  const [flashLoading, setFlashLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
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

  useEffect(() => { void loadFlashInfo(); }, [loadFlashInfo]);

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

  return (
    <>
      {flashLoading && (<div className="flex items-center gap-2 py-4"><Loader2 size={14} className="animate-spin text-accent-primary" /><span className="text-xs text-text-secondary">{tr("readingStorageInfo")}</span></div>)}
      {!flashLoading && flashInfo && (
        <>
          <UsedBar used={flashInfo.usedSize} total={flashInfo.totalSize} />
          <div className="flex items-center gap-2 mt-2">
            <Button variant="secondary" size="sm" icon={<Download size={12} />} onClick={handleDownload} loading={downloading} disabled={flashInfo.usedSize === 0 || erasing}>{tr("downloadLogs")}</Button>
            <Button variant="secondary" size="sm" icon={<Trash2 size={12} />} onClick={() => setConfirmErase(true)} loading={erasing} disabled={flashInfo.usedSize === 0 || downloading || isHardBlocked} title={isHardBlocked ? hardBlockMessage : undefined}>{tr("erase")}</Button>
          </div>
          {downloading && (
            <div className="mt-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-2xs text-text-tertiary">{tr("downloadingBlackboxLog")}</span>
                <span className="text-2xs font-mono text-accent-primary">{downloadProgress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-bg-tertiary">
                <div className="h-full bg-accent-primary transition-[width]" style={{ width: `${downloadProgress}%` }} />
              </div>
            </div>
          )}
        </>
      )}
      {!flashLoading && !flashInfo && (
        <p className="text-2xs text-text-tertiary">
          {tr(flashUnsupported ? "storageUnsupported" : "storageUnreadable")}
        </p>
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
    </>
  );
}
