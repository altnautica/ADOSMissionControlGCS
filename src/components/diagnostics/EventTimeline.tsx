"use client";

/**
 * @module diagnostics/EventTimeline
 * @description What happened on the link, newest first: arming, mode changes,
 * errors, parameter writes, uploads and reconnects.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { EmptyNote, LIST_BOX, LIST_TABLE } from "@/components/fc/workbench/full-page";
import { useClockTick } from "@/lib/agent/freshness";
import { cn } from "@/lib/utils";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { useDiagnosticsStore, type EventType } from "@/stores/diagnostics-store";

/** Only what is wrong, or needs a second look, has a colour. */
const DOT: Partial<Record<EventType, string>> = {
  error: "bg-status-error",
  link_lost: "bg-status-error",
  disconnect: "bg-status-warning",
  reconnect_attempt: "bg-status-warning",
  arm: "bg-status-warning",
};

export function EventTimeline() {
  const t = useTranslations("fcLive");
  // The timeline ring is mutated in place, so its reference never changes.
  // Each logged event is a new object: selecting the newest one re-renders
  // exactly when an event lands, not on every frame bump.
  const latest = useDiagnosticsStore((s) => s.eventTimeline.latest());
  // Nothing picked shows everything.
  const [picked, setPicked] = useState<ReadonlySet<EventType>>(new Set());
  // The 1 Hz tick keeps the ages counting.
  useClockTick();

  const { events, types } = useMemo(() => {
    const all = latest ? useDiagnosticsStore.getState().eventTimeline.toArray().reverse() : [];
    return {
      types: [...new Set(all.map((e) => e.type))].sort(),
      events: picked.size === 0 ? all : all.filter((e) => picked.has(e.type)),
    };
  }, [latest, picked]);

  if (types.length === 0) return <EmptyNote>{t("noEvents")}</EmptyNote>;

  const now = Date.now();
  const age = (at: number): string => {
    const s = Math.max(0, Math.floor((now - at) / 1000));
    if (s < 60) return t("secondsAgo", { n: s });
    if (s < 3600) return t("minutesAgo", { n: Math.floor(s / 60) });
    return t("hoursAgo", { n: Math.floor(s / 3600) });
  };
  const toggle = (type: EventType) => {
    const next = new Set(picked);
    if (!next.delete(type)) next.add(type);
    setPicked(next);
  };

  return (
    <>
      <div role="group" aria-label={t("showEvents")} className="flex flex-wrap gap-1.5">
        {types.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={picked.has(type)}
            onClick={() => toggle(type)}
            className={cn(
              "h-7 cursor-pointer rounded-md px-2 text-xs transition-colors duration-press focus-ring",
              picked.has(type) ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary hover:text-text-primary",
            )}
          >
            {t(`event.${type}`)}
          </button>
        ))}
      </div>
      <div className={LIST_BOX}>
        <table className={LIST_TABLE}>
          <thead><tr><th>{t("time")}</th><th>{t("eventDrone")}</th><th>{t("eventKind")}</th><th className="w-full">{t("details")}</th><th className="text-right!">{t("ago")}</th></tr></thead>
          <tbody>
            {events.map((event, i) => (
              <tr key={`${event.timestamp}-${i}`}>
                <td className="font-mono tabular-nums text-text-tertiary">{new Date(event.timestamp).toLocaleTimeString("en-GB")}</td>
                <td className="whitespace-nowrap text-text-secondary">{event.drone?.name ?? NO_DATA_GLYPH}</td>
                <td className="whitespace-nowrap text-text-secondary">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className={cn("size-1.5 rounded-full", DOT[event.type] ?? "bg-border-strong")} />
                    {t(`event.${event.type}`)}
                  </span>
                </td>
                <td className="break-words text-text-primary">{event.description}</td>
                <td className="whitespace-nowrap text-right tabular-nums text-text-tertiary">{age(event.timestamp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
