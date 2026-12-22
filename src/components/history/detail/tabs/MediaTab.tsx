"use client";

/**
 * Media tab — thumbnail grid of photos/videos linked to a flight.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { get as idbGet } from "idb-keyval";
import { ChevronLeft, ChevronRight, Download, MapPin, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import type { FlightRecord, FlightMedia } from "@/lib/types";
import { formatCoord } from "@/lib/i18n/format";
import { downloadBlob } from "@/lib/download";
import { MediaUploader } from "../../media/MediaUploader";

export function MediaTab({ record }: { record: FlightRecord }) {
  const t = useTranslations("history.mediaTab");
  const [importOpen, setImportOpen] = useState(false);
  const media = useMemo(
    () => [...(record.media ?? [])].sort((a, b) => a.capturedAt - b.capturedAt),
    [record.media],
  );

  return (
    <Card
      title={media.length > 0 ? t("mediaCount", { count: media.length }) : t("media")}
      className="h-auto"
      trailing={
        <>
          {media.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Download size={14} />}
              onClick={() => void exportAll(media, record.id)}
            >
              {t("exportAll")}
            </Button>
          )}
          <Button variant="secondary" size="sm" icon={<Upload size={14} />} onClick={() => setImportOpen(true)}>
            {t("import")}
          </Button>
        </>
      }
    >
      {media.length === 0 ? (
        <p className="py-6 text-center text-xs text-text-tertiary">{t("none")}</p>
      ) : (
        <MediaGrid media={media} />
      )}
      <MediaUploader open={importOpen} onClose={() => setImportOpen(false)} />
    </Card>
  );
}

/** Download each file on its own, spaced so the browser keeps every one. */
async function exportAll(media: FlightMedia[], flightId: string): Promise<void> {
  for (const m of media) {
    const blob = await idbGet<Blob>(m.blobKey).catch(() => undefined);
    if (!blob) continue;
    downloadBlob(blob, `${flightId}-${new Date(m.capturedAt).toISOString().replace(/[:.]/g, "-")}-${m.name}`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

function MediaGrid({ media }: { media: FlightMedia[] }) {
  const t = useTranslations("history.mediaTab");
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map());
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const created = new Map<string, string>();
    void Promise.all(
      media.map(async (m) => {
        const blob = await idbGet<Blob>(m.blobKey).catch(() => undefined);
        if (blob && !cancelled) created.set(m.id, URL.createObjectURL(blob));
      }),
    ).then(() => {
      if (!cancelled) setUrls(new Map(created));
    });
    return () => {
      cancelled = true;
      for (const url of created.values()) URL.revokeObjectURL(url);
    };
  }, [media]);

  const close = useCallback(() => setOpenIndex(null), []);

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
        {media.map((m, i) => {
          const url = urls.get(m.id);
          const isImage = m.type.startsWith("image/");
          return (
            <button
              key={m.id}
              type="button"
              aria-label={t("open", { name: m.name })}
              onClick={() => setOpenIndex(i)}
              className="relative aspect-square cursor-pointer overflow-hidden rounded-md bg-bg-tertiary focus-ring"
            >
              {url && isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center text-2xs text-text-tertiary">
                  {isImage ? t("loading") : t("video")}
                </span>
              )}
              {m.lat !== undefined && (
                <MapPin size={12} aria-hidden className="absolute top-1.5 right-1.5 text-accent-primary" />
              )}
              <span className="absolute inset-x-0 bottom-0 truncate bg-bg-primary/80 px-1.5 py-0.5 text-left text-2xs text-text-secondary">
                {m.name}
              </span>
            </button>
          );
        })}
      </div>
      {openIndex !== null && media[openIndex] && (
        <Lightbox media={media} urls={urls} index={openIndex} onClose={close} onNavigate={setOpenIndex} />
      )}
    </>
  );
}

function Lightbox({
  media,
  urls,
  index,
  onClose,
  onNavigate,
}: {
  media: FlightMedia[];
  urls: ReadonlyMap<string, string>;
  index: number;
  onClose: () => void;
  onNavigate: (idx: number) => void;
}) {
  const t = useTranslations("history.mediaTab");
  const locale = useLocale();
  const item = media[index];
  const url = urls.get(item.id);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // A focused video steps through its own timeline.
      if (e.target instanceof HTMLVideoElement) return;
      if (e.key === "ArrowLeft" && index > 0) onNavigate(index - 1);
      if (e.key === "ArrowRight" && index < media.length - 1) onNavigate(index + 1);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [index, media.length, onNavigate]);

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      size="xl"
      footer={
        <>
          <span className="mr-auto text-xs text-text-secondary">
            {[
              new Date(item.capturedAt).toLocaleString(),
              item.lat !== undefined && item.lon !== undefined && formatCoord(item.lat, item.lon, 5, locale),
              `${index + 1} / ${media.length}`,
            ].filter(Boolean).join(" · ")}
          </span>
          <Button variant="secondary" size="icon" icon={<ChevronLeft size={16} />} aria-label={t("previous")} disabled={index === 0} onClick={() => onNavigate(index - 1)} />
          <Button variant="secondary" size="icon" icon={<ChevronRight size={16} />} aria-label={t("next")} disabled={index === media.length - 1} onClick={() => onNavigate(index + 1)} />
        </>
      }
    >
      <div className="flex h-full items-center justify-center">
        {url && item.type.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={item.name} className="max-h-full max-w-full object-contain" />
        ) : url ? (
          <video src={url} controls className="max-h-full max-w-full" />
        ) : (
          <p className="text-xs text-text-tertiary">{t("loading")}</p>
        )}
      </div>
    </Modal>
  );
}
