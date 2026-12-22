"use client";

/**
 * @module fc/visuals/LinkVisual
 * @description The telemetry radio over the last minute: signal and noise at
 * both ends, and the room between them that keeps the link up.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { live, useLive, write } from "./live";
import { Label, VisualFrame } from "./VisualFrame";

const WINDOW_MS = 60_000;
const X = 40;
const W = 340;
const TOP = 46;
const TALL = 170;
const FULL = 254;
const LINES = [
  { key: "rssi", tone: "stroke-accent-primary", dash: undefined },
  { key: "remrssi", tone: "stroke-status-success", dash: undefined },
  { key: "noise", tone: "stroke-accent-primary/60", dash: "4 4" },
  { key: "remnoise", tone: "stroke-status-success/60", dash: "4 4" },
] as const;

export function LinkVisual() {
  const t = useTranslations("fcVisuals.link");
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  useLive(() => {
    const newest = live("radio");
    if (note.current) note.current.hidden = newest !== null;
    const now = Date.now();
    const samples = newest ? useTelemetryStore.getState().radio.toArray().filter((s) => now - s.timestamp < WINDOW_MS) : [];
    LINES.forEach(({ key }, i) => {
      paths.current[i]?.setAttribute(
        "d",
        samples.map((s, k) => `${k ? "L" : "M"}${(X + (1 - (now - s.timestamp) / WINDOW_MS) * W).toFixed(1)} ${(TOP + TALL * (1 - Math.min(s[key], FULL) / FULL)).toFixed(1)}`).join(""),
      );
      write(numbers.current[i], newest ? String(newest[key]) : "—");
    });
  });
  return (
    <VisualFrame label={t("label")} note={note}>
      <rect x={X} y={TOP} width={W} height={TALL} rx={6} className="fill-bg-tertiary/60" />
      {[0, 0.5, 1].map((k) => <Label key={k} x={X - 6} y={TOP + TALL * (1 - k)} anchor="end" size={10}>{Math.round(FULL * k)}</Label>)}
      {LINES.map(({ key, tone, dash }, i) => (
        <g key={key}>
          <path ref={(el) => { paths.current[i] = el; }} className={`fill-none ${tone}`} strokeWidth={2} strokeDasharray={dash} strokeLinejoin="round" />
          <path d={`M${X + i * 86} 14h16`} className={tone} strokeWidth={3} strokeDasharray={dash} />
          <Label x={X + 22 + i * 86} y={14} anchor="start" size={10}>{t(key)}</Label>
          <Label x={X + 22 + i * 86} y={31} anchor="start" size={13} tone="ink" bold textRef={(el) => { numbers.current[i] = el; }} />
        </g>
      ))}
      <Label x={X + W} y={TOP + TALL + 16} anchor="end">{t("window")}</Label>
    </VisualFrame>
  );
}
