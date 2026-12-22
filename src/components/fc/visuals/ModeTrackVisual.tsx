"use client";

/**
 * @module fc/visuals/ModeTrackVisual
 * @description The mode switch as a track of pulse ranges, each with the mode
 * it selects, and a needle where the switch is now.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { live, pulse01, show, useLive } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

export interface ModeRange {
  from: number;
  to: number;
  label: string;
}

/** ArduPilot's fixed six-position bands. */
const AP_EDGES = [1000, 1231, 1361, 1491, 1621, 1750, 2000];

const X = 78;
const TOP = 16;
const TALL = 268;
const y = (us: number) => TOP + pulse01(us) * TALL;

/** The track alone, for firmwares whose ranges come from elsewhere. */
export function ModeTrack({ ranges, channel }: { ranges: readonly ModeRange[]; channel: number | null }) {
  const t = useTranslations("fcVisuals.modes");
  const needle = useRef<SVGGElement>(null);
  const rows = useRef<(SVGGElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  useLive(() => {
    const us = channel ? live("rc")?.channels[channel - 1] || null : null;
    show(needle.current, us !== null);
    if (note.current) note.current.hidden = us !== null;
    if (us !== null) needle.current?.setAttribute("transform", `translate(0 ${y(us)})`);
    ranges.forEach((r, i) => {
      const on = us !== null && us >= r.from && us < r.to;
      rows.current[i]?.setAttribute("data-on", String(on));
    });
  });
  return (
    <VisualFrame label={t("label", { channel: channel ?? "—" })} note={note}>
      <rect x={X - 12} y={TOP} width={24} height={TALL} rx={6} className="fill-bg-tertiary" />
      {ranges.map((r, i) => (
        <g
          key={`${r.from}-${i}`}
          ref={(el) => { rows.current[i] = el; }}
          className="group"
        >
          <rect x={X - 12} y={y(r.from) + 1} width={24} height={Math.max(2, y(r.to) - y(r.from) - 2)} rx={4} className="fill-border-strong group-data-[on=true]:fill-accent-primary" />
          <rect x={X + 22} y={y(r.from) + 3} width={280} height={Math.max(2, y(r.to) - y(r.from) - 6)} rx={6} className="fill-bg-tertiary/60 stroke-transparent group-data-[on=true]:fill-accent-primary/15 group-data-[on=true]:stroke-accent-primary" />
          <Label x={X + 34} y={(y(r.from) + y(r.to)) / 2} anchor="start" tone="ink" size={13} bold>{r.label}</Label>
          <Label x={X - 20} y={y(r.from)} anchor="end" size={9}>{r.from}</Label>
        </g>
      ))}
      <Label x={X - 20} y={y(2000)} anchor="end" size={9}>2000</Label>
      <g ref={needle} style={{ display: "none" }}>
        <path d={`M${X - 16} 0h32`} className="stroke-text-primary" strokeWidth={3} strokeLinecap="round" />
      </g>
    </VisualFrame>
  );
}

export function ModeTrackVisual({ values }: FcVisualProps) {
  const metadata = useParamMetadataMap();
  const t = useTranslations("fcVisuals.modes");
  const name = (param: string, value: number) => metadata.get(param)?.values?.get(value) ?? String(value);
  // Rover spells its slots MODEn, Copter and Plane FLTMODEn, PX4 COM_FLTMODEn.
  const prefix = ["FLTMODE", "MODE", "COM_FLTMODE"].find((p) => values.get(`${p}1`) !== undefined);
  const px4 = prefix === "COM_FLTMODE";
  const ranges = prefix
    ? Array.from({ length: 6 }, (_, i): ModeRange => {
        const param = `${prefix}${i + 1}`;
        const value = values.get(param);
        return {
          from: px4 ? 1000 + (i * 1000) / 6 : AP_EDGES[i],
          to: px4 ? 1000 + ((i + 1) * 1000) / 6 : AP_EDGES[i + 1],
          label: value === undefined ? t("notReported") : name(param, value),
        };
      }).map((r) => ({ ...r, from: Math.round(r.from), to: Math.round(r.to) }))
    : [];
  const channel = firstOf(values, "FLTMODE_CH", "MODE_CH", "RC_MAP_FLTMODE")?.value || null;
  return <ModeTrack ranges={ranges} channel={channel} />;
}
