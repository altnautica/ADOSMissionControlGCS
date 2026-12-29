"use client";

/**
 * @module fc/visuals/OsdVisual
 * @description The picture in the goggles: placed text on the character grid
 * over an artificial horizon. For iNav's settings it shows live readings, and
 * blinks the ones past their alarm.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { VisualFrame } from "./VisualFrame";

const W = 400;
const H = 300;
/** Room between the edge of the picture and its first and last characters. */
const EDGE = 8;

export interface OsdText {
  id: string;
  /** Character cell from the top left. */
  col: number;
  row: number;
  text: string;
}

/** Text on a `cols` by `rows` grid, scaled to fill the frame. */
export function OsdPicture({ label, cols, rows, items }: { label: string; cols: number; rows: number; items: readonly OsdText[] }) {
  const cw = (W - 2 * EDGE) / cols;
  const ch = (H - 2 * EDGE) / rows;
  return (
    <VisualFrame label={label}>
      <rect x={1} y={1} width={W - 2} height={H - 2} rx={6} className="fill-media stroke-border-strong" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      {items.map((item) => (
        <text key={item.id} x={EDGE + item.col * cw} y={EDGE + (item.row + 0.5) * ch} dominantBaseline="central" fontSize={Math.min(ch * 0.72, cw * 1.6)} className="fill-on-media font-mono">
          {item.text}
        </text>
      ))}
    </VisualFrame>
  );
}

interface Reading {
  id: string;
  x: number;
  y: number;
  anchor: "start" | "end";
  /** Text now, and whether it is past its alarm; null without a live value. */
  read: (v: FcValues) => { text: string; alarm: boolean } | null;
}

const past = (value: number, limit: number | undefined, worse: "above" | "below") =>
  limit !== undefined && limit !== 0 && (worse === "above" ? value > limit : value < limit);

const READINGS: readonly Reading[] = [
  {
    id: "rssi", x: 16, y: 28, anchor: "start",
    read: (v) => {
      const rc = live("rc");
      if (!rc || rc.rssi === undefined) return null;
      const pct = Math.round((rc.rssi / 255) * 100);
      return { text: `RSSI ${pct}%`, alarm: past(pct, v.get("osd_rssi_alarm"), "below") };
    },
  },
  {
    id: "volts", x: 384, y: 28, anchor: "end",
    read: () => {
      const b = live("battery");
      return b ? { text: `${b.voltage.toFixed(1)}V`, alarm: false } : null;
    },
  },
  {
    id: "amps", x: 384, y: 52, anchor: "end",
    read: (v) => {
      const amps = live("battery")?.current;
      return amps === undefined ? null : { text: `${amps.toFixed(1)}A`, alarm: past(amps, v.get("osd_current_alarm"), "above") };
    },
  },
  {
    id: "speed", x: 16, y: 150, anchor: "start",
    read: () => {
      const speed = live("vfr")?.groundspeed;
      return speed === undefined ? null : { text: `${Math.round(speed * 3.6)}km/h`, alarm: false };
    },
  },
  {
    id: "height", x: 384, y: 150, anchor: "end",
    read: (v) => {
      const p = live("position");
      return p?.relativeAlt === undefined ? null : { text: `${Math.round(p.relativeAlt)}m`, alarm: past(p.relativeAlt, v.get("osd_alt_alarm"), "above") };
    },
  },
];

const ALARM_TEXT = "fill-on-media font-mono data-[alarm=true]:animate-pulse data-[alarm=true]:fill-status-warning motion-reduce:data-[alarm=true]:animate-none";

export function OsdVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.osd");
  const texts = useRef<(SVGTextElement | null)[]>([]);
  const horizon = useRef<SVGGElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const reverse = values.get("osd_ahi_reverse_roll") === 1 ? -1 : 1;
  useLive(() => {
    const attitude = live("attitude");
    if (note.current) note.current.hidden = attitude !== null;
    if (attitude) {
      const pitch = Math.max(-30, Math.min(30, attitude.pitch));
      horizon.current?.setAttribute("transform", `rotate(${-attitude.roll * reverse} 200 150) translate(0 ${pitch * 3})`);
    }
    READINGS.forEach((r, i) => {
      const now = r.read(values);
      write(texts.current[i], now?.text ?? "—");
      texts.current[i]?.setAttribute("data-alarm", String(now?.alarm ?? false));
    });
  });
  return (
    <VisualFrame label={t("label")} note={note}>
      <rect x={1} y={1} width={W - 2} height={H - 2} rx={6} className="fill-media stroke-border-strong" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <g ref={horizon} className="stroke-on-media/70" strokeWidth={2}>
        <path d="M130 150h48M222 150h48" />
        <path d="M150 120h22M228 120h22M150 180h22M228 180h22" strokeDasharray="4 3" strokeWidth={1.2} />
      </g>
      <path d="M186 150h9M205 150h9M200 145v-6" className="stroke-on-media" strokeWidth={2} />
      {READINGS.map((r, i) => (
        <text key={r.id} ref={(el) => { texts.current[i] = el; }} x={r.x} y={r.y} textAnchor={r.anchor} fontSize={18} className={ALARM_TEXT} />
      ))}
    </VisualFrame>
  );
}
