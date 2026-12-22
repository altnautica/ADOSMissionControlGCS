"use client";

/**
 * @module fc/visuals/GpsVisual
 * @description The receiver's fix and accuracy, and where the antenna sits on
 * the vehicle.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const FIX = ["none", "none", "2d", "3d", "dgps", "rtkFloat", "rtkFixed"] as const;
/** Metres each antenna offset is drawn over. */
const REACH_M = 0.5;

export function GpsVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.gps");
  const rings = useRef<SVGGElement>(null);
  const fix = useRef<SVGTextElement>(null);
  const sats = useRef<SVGTextElement>(null);
  const hdop = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const g = live("gps");
    if (note.current) note.current.hidden = g !== null;
    const locked = g !== null && g.fixType >= 3;
    rings.current?.setAttribute("data-fix", g === null ? "unknown" : locked ? "good" : "none");
    write(fix.current, g === null ? "—" : t(`fix.${FIX[Math.min(g.fixType, FIX.length - 1)]}`));
    write(sats.current, g?.satellites === undefined ? "—" : String(g.satellites));
    write(hdop.current, shown(g?.hdop, "", 1));
  });

  const antennas = [1, 2].flatMap((n) => {
    const forward = firstOf(values, `GPS${n}_POS_X`, ...(n === 1 ? ["EKF2_GPS_POS_X"] : []));
    const right = firstOf(values, `GPS${n}_POS_Y`, ...(n === 1 ? ["EKF2_GPS_POS_Y"] : []));
    return forward && right ? [{ n, x: right.value, y: forward.value }] : [];
  });
  return (
    <VisualFrame label={t("label")} note={note}>
      <g transform={antennas.length ? undefined : "translate(90 0)"}>
      <g ref={rings} data-fix="unknown" className="group" transform="translate(110 112)">
        {[28, 56, 84].map((r) => (
          <circle key={r} r={r} className="fill-none stroke-border-strong group-data-[fix=good]:stroke-status-success/70 group-data-[fix=none]:stroke-status-warning/70" strokeWidth={r === 28 ? 3 : 1.5} />
        ))}
        <path d="M0 -92V92M-92 0H92" className="stroke-border-default" />
        <circle r={6} className="fill-text-tertiary group-data-[fix=good]:fill-status-success group-data-[fix=none]:fill-status-warning" />
      </g>
      <Label x={110} y={226} tone="ink" size={16} bold textRef={fix} />
      <Label x={64} y={256} tone="ink" size={15} textRef={sats} />
      <Label x={64} y={274}>{t("satellites")}</Label>
      <Label x={156} y={256} tone="ink" size={15} textRef={hdop} />
      <Label x={156} y={274}>HDOP</Label>
      </g>
      {antennas.length > 0 && <>
      <g transform="translate(300 122)">
        <path d="M0 -92l6 10h-12z" className="fill-text-tertiary" />
        <rect x={-70} y={-76} width={140} height={152} rx={12} className="fill-bg-tertiary/60 stroke-border-strong" />
        <path d="M0 -70V70M-64 0H64" className="stroke-border-default" />
        {antennas.map((a) => (
          <g key={a.n} transform={`translate(${Math.max(-1, Math.min(1, a.x / REACH_M)) * 60} ${-Math.max(-1, Math.min(1, a.y / REACH_M)) * 66})`}>
            <circle r={11} className="fill-accent-primary/25 stroke-accent-primary" strokeWidth={1.5} />
            <Label x={0} y={1} tone="ink" size={11} bold>{a.n}</Label>
          </g>
        ))}
      </g>
      <Label x={300} y={226} tone="ink" size={12}>
        {t("offset", { x: (antennas[0].y * 100).toFixed(0), y: (antennas[0].x * 100).toFixed(0) })}
      </Label>
      <Label x={300} y={246}>{t("antenna")}</Label>
      </>}
    </VisualFrame>
  );
}
