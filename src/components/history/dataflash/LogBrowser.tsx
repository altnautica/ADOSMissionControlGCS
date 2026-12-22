"use client";

/**
 * Onboard log browser modal.
 *
 * Lists logs on the connected FC, lets the user select one or more,
 * downloads them through the existing protocol layer, detects the format
 * (ArduPilot dataflash or PX4 ULog), splits into FlightRecords, and ingests
 * via the history store. Every download reports its outcome, including a
 * log that holds no flight.
 *
 * Real hardware only: in demo mode it says so and offers no download.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ui/meter";
import { Modal } from "@/components/ui/modal";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { cn, formatErrorMessage, isDemoMode } from "@/lib/utils";
import { detectFlightLogFormat, importFlightLog } from "@/lib/flight-log-import";
import type { LogEntry } from "@/lib/protocol/types/mission";

interface LogBrowserProps {
  open: boolean;
  onClose: () => void;
}

interface DownloadProgress {
  logId: number;
  received: number;
  total: number;
}

interface ImportTotals {
  /** Logs downloaded and read. */
  logs: number;
  flightsImported: number;
  duplicates: number;
  bytes: number;
  rcInMissing: boolean;
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtTimestamp(secs: number): string {
  if (!secs) return "—";
  return new Date(secs * 1000).toLocaleString();
}

/** Mounts the dialog body only while open, so every opening starts fresh. */
export function LogBrowser({ open, onClose }: LogBrowserProps) {
  if (!open) return null;
  return <LogBrowserDialog onClose={onClose} />;
}

function LogBrowserDialog({ onClose }: { onClose: () => void }) {
  const tq = useTranslations("history.logBrowser");
  const t = useTranslations("history");
  const selectedDrone = useDroneManager((s) => s.getSelectedDrone());
  const armState = useDroneStore((s) => s.armState);
  const isArmed = armState === "armed";
  const demo = isDemoMode();

  const [logs, setLogs] = useState<LogEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [importing, setImporting] = useState(false);
  const [summary, setSummary] = useState<ImportTotals | null>(null);
  const [cancelled, setCancelled] = useState(false);
  // Set by Cancel so the rejected download reads as a cancel, not a failure.
  const cancelRequestedRef = useRef(false);

  // Betaflight and iNav keep blackbox logs in flash behind a different
  // protocol; their adapters do not offer an onboard log list.
  const canListLogs = selectedDrone?.protocol.getCapabilities().supportsLogDownload ?? false;
  const blocked = demo
    ? t("logBrowserMockNotice")
    : !selectedDrone
      ? t("logBrowserNoDrone")
      : isArmed
        ? t("logBrowserArmedRefuse")
        : !canListLogs
          ? tq("thisFlightControllerAposS")
          : null;
  const ready = blocked === null;

  const refresh = useCallback(async () => {
    if (!selectedDrone || !ready) return;
    setLoading(true);
    setError(null);
    try {
      setLogs(await selectedDrone.protocol.getLogList());
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedDrone, ready]);

  // The list is read once when the dialog opens on a controller that has one.
  const requestedRef = useRef(false);
  useEffect(() => {
    if (requestedRef.current || !ready) return;
    requestedRef.current = true;
    void refresh();
  }, [ready, refresh]);

  const handleDownload = useCallback(async () => {
    if (!selectedDrone || selectedIds.size === 0 || !ready) return;
    setImporting(true);
    setError(null);
    setSummary(null);
    setCancelled(false);
    cancelRequestedRef.current = false;

    const totals: ImportTotals = { logs: 0, flightsImported: 0, duplicates: 0, bytes: 0, rcInMissing: false };
    try {
      for (const id of selectedIds) {
        // LOG_DATA carries no total, so the listed LOG_ENTRY size is both the
        // progress denominator and the completeness check.
        const expected = logs?.find((l) => l.id === id)?.size ?? 0;
        setProgress({ logId: id, received: 0, total: expected });
        const buffer = await selectedDrone.protocol.downloadLog(id, (received, total) => {
          setProgress({ logId: id, received, total: total > 0 ? total : expected });
        });
        if (buffer.byteLength === 0) throw new Error(tq("emptyLog", { id }));
        if (expected > 0 && buffer.byteLength < expected) {
          throw new Error(
            tq("incompleteLog", { id, received: fmtBytes(buffer.byteLength), expected: fmtBytes(expected) }),
          );
        }
        const ext = detectFlightLogFormat(buffer.subarray(0, 16), "") === "ulg" ? "ulg" : "bin";
        const result = await importFlightLog(buffer, {
          filename: `log-${id}.${ext}`,
          droneId: selectedDrone.id,
          droneName: selectedDrone.name,
        });
        totals.logs += 1;
        totals.flightsImported += result.flightsImported;
        totals.duplicates += result.duplicates;
        totals.bytes += buffer.byteLength;
        if (result.rcInMissing) totals.rcInMissing = true;
      }
    } catch (err) {
      if (cancelRequestedRef.current) setCancelled(true);
      else setError(formatErrorMessage(err));
    } finally {
      // Logs fully read before a cancel or failure stay reported.
      if (totals.logs > 0) setSummary(totals);
      setProgress(null);
      setImporting(false);
    }
  }, [selectedDrone, selectedIds, logs, ready, tq]);

  const cancelDownload = () => {
    cancelRequestedRef.current = true;
    selectedDrone?.protocol.cancelLogDownload();
  };

  const toggleSelect = (id: number) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <Modal
      open
      onClose={onClose}
      title={t("logBrowserTitle")}
      closeBlocked={importing}
      footer={
        <>
          {ready && (
            <Button
              variant="ghost"
              className="mr-auto"
              icon={<RefreshCcw size={14} />}
              loading={loading}
              disabled={importing}
              onClick={() => void refresh()}
            >
              {t("logBrowserRefresh")}
            </Button>
          )}
          {importing ? (
            <Button variant="secondary" onClick={cancelDownload}>{t("logBrowserCancel")}</Button>
          ) : (
            <Button variant="ghost" onClick={onClose}>{tq("close")}</Button>
          )}
          {ready && (
            <Button loading={importing} disabled={selectedIds.size === 0} onClick={() => void handleDownload()}>
              {tq("importCount", { count: selectedIds.size })}
            </Button>
          )}
        </>
      }
    >
      <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
        {blocked && <Notice tone={isArmed ? "error" : "warning"}>{blocked}</Notice>}

        {ready && logs === null && loading && <p className="text-xs text-text-tertiary">{tq("reading")}</p>}
        {ready && logs?.length === 0 && <p className="text-xs text-text-tertiary">{t("logBrowserNoLogs")}</p>}
        {ready && logs && logs.length > 0 && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border-default text-text-secondary">
                <th scope="col" className="w-9 py-1.5" />
                <th scope="col" className="py-1.5 pr-2 text-left font-medium">{tq("log")}</th>
                <th scope="col" className="px-2 py-1.5 text-left font-medium">{tq("time")}</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">{tq("size")}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className="cursor-pointer border-b border-border-default last:border-0 hover:bg-bg-tertiary"
                  onClick={() => toggleSelect(log.id)}
                >
                  <td className="py-1.5 text-center">
                    <input
                      type="checkbox"
                      aria-label={tq("selectLog", { id: log.id })}
                      checked={selectedIds.has(log.id)}
                      onChange={() => toggleSelect(log.id)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </td>
                  <td className="py-1.5 pr-2 font-mono text-text-primary tabular-nums">{log.id}</td>
                  <td className="px-2 py-1.5 text-text-secondary">{fmtTimestamp(log.timeUtc)}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-text-primary tabular-nums">{fmtBytes(log.size)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {progress && (
          <Meter
            badWhen="none"
            value={progress.total > 0 ? (progress.received / progress.total) * 100 : null}
            label={tq("log")}
            detail={t("logBrowserDownloading", {
              received: fmtBytes(progress.received),
              total: fmtBytes(progress.total),
            })}
          />
        )}

        {error && <Notice tone="error">{t("logBrowserParseError", { message: error })}</Notice>}
        {cancelled && <Notice>{tq("downloadCancelledNothingWasImported")}</Notice>}
        {summary && <ImportSummary totals={summary} />}
      </div>
    </Modal>
  );
}

function ImportSummary({ totals }: { totals: ImportTotals }) {
  const t = useTranslations("history");
  const { flightsImported, duplicates, bytes, rcInMissing } = totals;
  return (
    <Notice tone={flightsImported > 0 ? "success" : "warning"}>
      {flightsImported > 0
        ? t("logBrowserSuccess", { flights: flightsImported, bytes: fmtBytes(bytes) })
        : duplicates === 0 && t("logBrowserNoFlights", { bytes: fmtBytes(bytes) })}
      {duplicates > 0 && <p>{t("logBrowserDuplicates", { count: duplicates })}</p>}
      {flightsImported > 0 && rcInMissing && <p>{t("logBrowserRcInMissing")}</p>}
    </Notice>
  );
}

const NOTICE_TONE = {
  neutral: "bg-bg-tertiary",
  success: "bg-status-success/10",
  warning: "bg-status-warning/10",
  error: "bg-status-error/10",
} as const;

function Notice({ tone = "neutral", children }: { tone?: keyof typeof NOTICE_TONE; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-md px-3 py-2 text-xs text-text-primary", NOTICE_TONE[tone])}
    >
      {children}
    </div>
  );
}
