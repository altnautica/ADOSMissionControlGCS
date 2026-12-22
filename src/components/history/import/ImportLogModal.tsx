"use client";

/**
 * Universal log import modal — auto-detects .bin / .ulg / .tlog / .json
 * by magic bytes and dispatches to the appropriate parser.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ui/meter";
import { Modal } from "@/components/ui/modal";
import { detectFlightLogFormat, importFlightLog, type FlightLogFormat } from "@/lib/flight-log-import";
import { cn, formatErrorMessage } from "@/lib/utils";
import { FileDropZone } from "../FileDropZone";

interface ParsedFile {
  file: File;
  format: FlightLogFormat;
  status: "pending" | "importing" | "done" | "error";
  /** Fraction parsed while importing, 0..1. */
  progress?: number;
  flightCount?: number;
  duplicates?: number;
  error?: string;
}

const FORMAT_LABELS: Record<Exclude<FlightLogFormat, "unknown">, string> = {
  bin: "ArduPilot (.bin)",
  ulg: "PX4 ULog (.ulg)",
  tlog: "MAVLink (.tlog)",
  json: "ADOS JSON",
};

interface ImportLogModalProps {
  open: boolean;
  onClose: () => void;
}

/** Mounts the dialog body only while open, so every opening starts fresh. */
export function ImportLogModal({ open, onClose }: ImportLogModalProps) {
  if (!open) return null;
  return <ImportLogDialog onClose={onClose} />;
}

function ImportLogDialog({ onClose }: { onClose: () => void }) {
  const tq = useTranslations("history.importLogModal");
  const [files, setFiles] = useState<ParsedFile[]>([]);
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState(false);
  // The running import's controller; a ref so a second click before the
  // re-render cannot start a parallel run over the same files.
  const runRef = useRef<AbortController | null>(null);

  // Closing the dialog cancels the parse in flight.
  useEffect(() => () => runRef.current?.abort(), []);

  const handleFiles = useCallback(async (picked: File[]) => {
    const parsed: ParsedFile[] = [];
    for (const file of picked) {
      const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      parsed.push({ file, format: detectFlightLogFormat(header, file.name), status: "pending" });
    }
    setDone(false);
    setFiles((prev) => [...prev, ...parsed]);
  }, []);

  const handleImport = useCallback(async () => {
    if (runRef.current) return;
    const run = new AbortController();
    runRef.current = run;
    setImporting(true);
    // Only files not yet attempted: earlier imports stay as they are.
    const queue = files.flatMap((pf, i) => (pf.status === "pending" ? [i] : []));
    const setStatus = (i: number, patch: Partial<ParsedFile>) =>
      setFiles((prev) => prev.map((f, j) => (j === i ? { ...f, ...patch } : f)));

    try {
      for (const i of queue) {
        if (run.signal.aborted) break;
        const pf = files[i];
        if (pf.format === "unknown") {
          setStatus(i, { status: "error", error: tq("unknownFormat") });
          continue;
        }
        setStatus(i, { status: "importing", progress: 0 });
        try {
          const bytes = new Uint8Array(await pf.file.arrayBuffer());
          const result = await importFlightLog(bytes, {
            filename: pf.file.name,
            onProgress: (fraction) => setStatus(i, { progress: fraction }),
            signal: run.signal,
          });
          setStatus(i, { status: "done", flightCount: result.flightsImported, duplicates: result.duplicates });
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            // Cancelled: nothing was added, so the file can be imported again.
            setStatus(i, { status: "pending", progress: undefined });
            break;
          }
          setStatus(i, { status: "error", error: formatErrorMessage(err) });
        }
      }
    } finally {
      runRef.current = null;
      setImporting(false);
      if (!run.signal.aborted) setDone(true);
    }
  }, [files, tq]);

  const importable = files.filter((f) => f.format !== "unknown" && f.status === "pending").length;
  const flights = files.reduce((n, f) => n + (f.status === "done" ? (f.flightCount ?? 0) : 0), 0);
  const failed = files.filter((f) => f.status === "error").length;

  return (
    <Modal
      open
      onClose={onClose}
      title={tq("importFlightLogs")}
      footer={
        importing ? (
          <Button variant="secondary" onClick={() => runRef.current?.abort()}>{tq("cancel")}</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>{tq("close")}</Button>
            {importable > 0 && (
              <Button onClick={() => void handleImport()}>{tq("importFiles", { count: importable })}</Button>
            )}
          </>
        )
      }
    >
      <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
        {!importing && (
          <FileDropZone
            label={tq("dropLogFilesHereOr")}
            hint="ArduPilot .bin · PX4 .ulg · MAVLink .tlog · ADOS .json"
            accept=".bin,.ulg,.ulog,.tlog,.json"
            onFiles={(picked) => void handleFiles(picked)}
          />
        )}

        {done && (
          <p role="status" className="flex items-center gap-2 text-xs text-text-primary">
            {failed > 0 ? (
              <AlertCircle size={14} className="shrink-0 text-status-error" aria-hidden />
            ) : (
              <Check size={14} className="shrink-0 text-status-success" aria-hidden />
            )}
            {[tq("done", { count: flights }), failed > 0 && tq("failed", { count: failed })].filter(Boolean).join(" ")}
          </p>
        )}

        {files.length > 0 && (
          <ul className="flex flex-col divide-y divide-border-default text-xs">
            {files.map((pf, i) => (
              <li key={i} className="flex items-center gap-3 py-1.5">
                <span className="min-w-0 flex-1 truncate text-text-primary" title={pf.file.name}>{pf.file.name}</span>
                {pf.status === "importing" ? (
                  <Meter
                    bare
                    badWhen="none"
                    value={(pf.progress ?? 0) * 100}
                    label={tq("importingFile", { name: pf.file.name })}
                    className="w-32 shrink-0"
                  />
                ) : (
                  <FileOutcome file={pf} />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function FileOutcome({ file }: { file: ParsedFile }) {
  const tq = useTranslations("history.importLogModal");
  if (file.status === "done") {
    return (
      <span className="shrink-0 text-status-success">
        {[
          tq("flights", { count: file.flightCount ?? 0 }),
          file.duplicates ? tq("duplicates", { count: file.duplicates }) : null,
        ].filter(Boolean).join(" · ")}
      </span>
    );
  }
  if (file.status === "error") {
    return <span className="max-w-[60%] text-right break-words text-status-error">{file.error}</span>;
  }
  return (
    <span className={cn("shrink-0", file.format === "unknown" ? "text-status-error" : "text-text-tertiary")}>
      {file.format === "unknown" ? tq("unknownFormat") : FORMAT_LABELS[file.format]}
    </span>
  );
}
