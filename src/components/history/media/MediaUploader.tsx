"use client";

/**
 * Media import — read each photo or video's capture time and position, link
 * it to the flight that was in the air then, and let the operator pick the
 * flight for a file no flight matches. A file of an unsupported type is
 * listed, not dropped in silence.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { set as idbSet } from "idb-keyval";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useHistoryStore } from "@/stores/history-store";
import type { FlightMedia, FlightRecord } from "@/lib/types";
import { formatDate, formatErrorMessage, formatTime } from "@/lib/utils";
import { FileDropZone } from "../FileDropZone";

const ACCEPTED_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif",
  "video/mp4", "video/quicktime", "video/webm",
]);

interface ParsedMedia {
  file: File;
  capturedAt: number;
  lat?: number;
  lon?: number;
  alt?: number;
  /** The flight it goes to: matched by time, or picked. */
  flightId?: string;
  /** Outcome of the last import attempt for this file. */
  result?: { ok: true } | { ok: false; error: string };
}

interface MediaUploaderProps {
  open: boolean;
  onClose: () => void;
}

/** Mounts the dialog body only while open, so every opening starts fresh. */
export function MediaUploader({ open, onClose }: MediaUploaderProps) {
  if (!open) return null;
  return <MediaUploaderDialog onClose={onClose} />;
}

function flightLabel(r: FlightRecord): string {
  const start = r.startTime ?? r.date;
  return `${r.customName ?? r.droneName} · ${formatDate(start)} ${formatTime(start)}`;
}

function MediaUploaderDialog({ onClose }: { onClose: () => void }) {
  const tq = useTranslations("history.mediaUploader");
  const [parsed, setParsed] = useState<ParsedMedia[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const records = useHistoryStore((s) => s.records);

  const flightOptions = useMemo(
    () => records.filter((r) => !r.deleted).map((r) => ({ value: r.id, label: flightLabel(r) })),
    [records],
  );

  const handleFiles = useCallback(
    async (picked: File[]) => {
      setRejected(picked.filter((f) => !ACCEPTED_TYPES.has(f.type)).map((f) => f.name));
      const accepted = picked.filter((f) => ACCEPTED_TYPES.has(f.type));
      if (accepted.length === 0) return;

      // Loaded on first use, and never on the server.
      const exifr = await import("exifr");
      const results = await Promise.all(
        accepted.map(async (file): Promise<ParsedMedia> => {
          const item: ParsedMedia = { file, capturedAt: file.lastModified };
          try {
            const exif = await exifr.parse(file, {
              pick: ["DateTimeOriginal", "CreateDate", "GPSLatitude", "GPSLongitude", "GPSAltitude"],
            });
            const taken = [exif?.DateTimeOriginal, exif?.CreateDate].find((d) => d instanceof Date);
            if (taken) item.capturedAt = taken.getTime();
            if (typeof exif?.latitude === "number") item.lat = exif.latitude;
            if (typeof exif?.longitude === "number") item.lon = exif.longitude;
            if (typeof exif?.GPSAltitude === "number") item.alt = exif.GPSAltitude;
          } catch {
            // No EXIF: the file's own time stands.
          }
          item.flightId = findMatchingFlight(records, item.capturedAt)?.id;
          return item;
        }),
      );
      setParsed((prev) => [...prev, ...results]);
    },
    [records],
  );

  const pending = parsed.filter((p) => p.flightId && !p.result?.ok);
  const unmatched = parsed.filter((p) => !p.flightId).length;
  const imported = parsed.filter((p) => p.result?.ok).length;

  const handleImport = async () => {
    setImporting(true);
    const outcome = new Map<ParsedMedia, NonNullable<ParsedMedia["result"]>>();
    try {
      for (const item of pending) {
        const flightId = item.flightId;
        if (!flightId) continue;
        const id = crypto.randomUUID();
        const blobKey = `media:${flightId}:${id}`;
        try {
          // A File is a Blob: store it as is instead of reading a copy into memory.
          await idbSet(blobKey, item.file);
        } catch (err) {
          outcome.set(item, { ok: false, error: formatErrorMessage(err) });
          continue;
        }
        outcome.set(item, { ok: true });
        const media: FlightMedia = {
          id,
          name: item.file.name,
          type: item.file.type,
          size: item.file.size,
          capturedAt: item.capturedAt,
          lat: item.lat,
          lon: item.lon,
          alt: item.alt,
          blobKey,
        };
        const store = useHistoryStore.getState();
        const existing = store.records.find((r) => r.id === flightId)?.media ?? [];
        store.updateRecord(flightId, { media: [...existing, media] });
      }
      await useHistoryStore.getState().persistToIDB();
    } finally {
      setParsed((prev) => prev.map((p) => (outcome.has(p) ? { ...p, result: outcome.get(p) } : p)));
      setImporting(false);
    }
  };

  const pickFlight = (item: ParsedMedia, flightId: string) =>
    setParsed((prev) => prev.map((p) => (p === item ? { ...p, flightId } : p)));

  return (
    <Modal
      open
      onClose={onClose}
      title={tq("importMedia")}
      closeBlocked={importing}
      footer={
        <>
          {parsed.length > 0 && (
            <span role="status" className="mr-auto text-xs text-text-secondary">
              {[
                imported > 0 && tq("imported", { count: imported }),
                unmatched > 0 && tq("unmatched", { count: unmatched }),
              ].filter(Boolean).join(" · ")}
            </span>
          )}
          <Button variant="ghost" onClick={onClose} disabled={importing}>{tq("close")}</Button>
          {(pending.length > 0 || importing) && (
            <Button loading={importing} onClick={() => void handleImport()}>
              {tq("importFiles", { count: pending.length })}
            </Button>
          )}
        </>
      }
    >
      <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
        <FileDropZone
          label={tq("dropPhotosOrVideosHere")}
          hint={tq("jpegPNGWebPHEICMP4")}
          accept="image/*,video/*"
          onFiles={(picked) => void handleFiles(picked)}
        />

        {rejected.length > 0 && (
          <p role="alert" className="text-xs break-words text-status-warning">
            {tq("unsupported", { count: rejected.length })} {rejected.join(", ")}
          </p>
        )}

        {parsed.length > 0 && (
          <ul className="flex flex-col divide-y divide-border-default text-xs">
            {parsed.map((p, i) => (
              <li key={i} className="flex items-center gap-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-text-primary" title={p.file.name}>{p.file.name}</p>
                  <p className={p.result && !p.result.ok ? "text-2xs text-status-error" : "text-2xs text-text-tertiary"}>
                    {p.result && !p.result.ok ? p.result.error : new Date(p.capturedAt).toLocaleString()}
                  </p>
                </div>
                {p.result?.ok ? (
                  <span className="flex shrink-0 items-center gap-1 text-status-success">
                    <Check size={14} aria-hidden />
                    {tq("done")}
                  </span>
                ) : (
                  <div className="w-64 shrink-0">
                    <Select
                      ariaLabel={tq("flightFor", { name: p.file.name })}
                      placeholder={tq("chooseFlight")}
                      options={flightOptions}
                      value={p.flightId ?? ""}
                      onChange={(id) => pickFlight(p, id)}
                      searchable
                      disabled={importing}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/** Find a flight whose time window contains the given timestamp (±60s buffer). */
function findMatchingFlight(
  records: FlightRecord[],
  timestampMs: number,
): FlightRecord | undefined {
  const BUFFER_MS = 60_000;
  return records.find((r) => {
    if (r.deleted) return false;
    const start = (r.startTime ?? r.date) - BUFFER_MS;
    const end = (r.endTime ?? r.startTime ?? r.date) + BUFFER_MS;
    return timestampMs >= start && timestampMs <= end;
  });
}
