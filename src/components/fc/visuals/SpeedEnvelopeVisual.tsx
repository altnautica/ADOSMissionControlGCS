"use client";

/**
 * @module fc/visuals/SpeedEnvelopeVisual
 * @description The airspeeds a wing may fly on one scale: stall, minimum,
 * cruise and maximum, with the live airspeed moving along it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const X = 30;
const W = 340;
const Y = 128;

export function SpeedEnvelopeVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.speed");
  const read = (...names: string[]) => firstOf(values, ...names)?.value ?? null;
  const stall = read("AIRSPEED_STALL", "FW_AIRSPD_STALL") || null;
  const min = read("AIRSPEED_MIN", "FW_AIRSPD_MIN");
  const cruise = read("AIRSPEED_CRUISE", "FW_AIRSPD_TRIM");
  const max = read("AIRSPEED_MAX", "FW_AIRSPD_MAX");
  const top = Math.max(max ?? 0, cruise ?? 0, 10) * 1.2;
  const at = (v: number) => X + clamp01(v / top) * W;
  const needle = useRef<SVGGElement>(null);
  const now = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const v = live("vfr")?.airspeed ?? null;
    show(needle.current, v !== null);
    if (note.current) note.current.hidden = v !== null;
    if (v !== null) needle.current?.setAttribute("transform", `translate(${at(v)} 0)`);
    write(now.current, shown(v, "m/s", 1));
  });

  const marks = [
    { v: stall, key: "stall", tone: "crit", row: 0 },
    { v: min, key: "min", tone: "warn", row: 1 },
    { v: cruise, key: "cruise", tone: "ink", row: 0 },
    { v: max, key: "max", tone: "warn", row: 1 },
  ] as const;
  return (
    <VisualFrame label={t("label", { min: shown(min, "m/s", 1), cruise: shown(cruise, "m/s", 1), max: shown(max, "m/s", 1) })} note={note} height={260}>
      <Label x={X} y={24} anchor="start">{t("airspeed")}</Label>
      <Label x={X} y={50} anchor="start" tone="ink" size={24} bold textRef={now} />
      <rect x={X} y={Y - 14} width={W} height={28} rx={6} className={min !== null && max !== null ? "fill-status-error/30" : "fill-bg-tertiary"} />
      {min !== null && max !== null && <rect x={at(min)} y={Y - 14} width={Math.max(0, at(max) - at(min))} height={28} className="fill-status-success/45" />}
      <rect x={X} y={Y - 14} width={W} height={28} rx={6} className="fill-none stroke-border-strong" />
      {marks.map(({ v, key, tone, row }) =>
        v === null ? null : (
          <g key={key}>
            <line x1={at(v)} x2={at(v)} y1={Y - 14} y2={Y + 30 + row * 34} className="stroke-text-secondary" strokeDasharray="3 3" />
            <Label x={at(v)} y={Y + 40 + row * 34} tone={tone} size={13} bold>{v.toFixed(1)}</Label>
            <Label x={at(v)} y={Y + 54 + row * 34}>{t(key)}</Label>
          </g>
        ),
      )}
      <g ref={needle} style={{ display: "none" }}>
        <path d={`M0 ${Y - 18}V${Y + 18}`} className="stroke-text-primary" strokeWidth={3} strokeLinecap="round" />
        <path d={`M-6 ${Y - 28}h12l-6 9z`} className="fill-text-primary" />
      </g>
    </VisualFrame>
  );
}
