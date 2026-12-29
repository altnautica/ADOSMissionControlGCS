"use client";

/**
 * @module fc/visuals/AuxTracksVisual
 * @description One track per switch channel in use, with the pulse ranges set
 * on it and a needle where the switch is now. A range the needle is in lights
 * up.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, live, show, useLive } from "./live";
import { Label, VisualFrame } from "./VisualFrame";

export interface AuxRange {
  id: string;
  /** Switch channel, 0 for AUX 1. */
  aux: number;
  from: number;
  to: number;
  label: string;
}

const X = 60;
const WIDE = 324;
const LANE = 22;
const GAP = 16;
/** Channels before AUX 1: the four sticks. */
const STICKS = 4;
/** The drawing is never shorter; a few tracks sit in the middle of it. */
const SHORTEST = 240;
const at = (us: number) => X + clamp01((us - 900) / 1200) * WIDE;

/** Ranges that overlap take separate lanes of their channel's track. */
export function lanesOf(ranges: readonly AuxRange[]): AuxRange[][] {
  const lanes: AuxRange[][] = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from)) {
    const lane = lanes.find((l) => l.at(-1)!.to <= range.from);
    if (lane) lane.push(range);
    else lanes.push([range]);
  }
  return lanes;
}

export function AuxTracksVisual({ ranges }: { ranges: readonly AuxRange[] }) {
  const t = useTranslations("fcVisuals.auxTracks");
  const needles = useRef(new Map<number, SVGLineElement>());
  const blocks = useRef(new Map<string, SVGGElement>());
  const note = useRef<HTMLSpanElement>(null);
  useLive(() => {
    const rc = live("rc");
    if (note.current) note.current.hidden = rc !== null || ranges.length === 0;
    for (const [aux, needle] of needles.current) {
      const us = rc?.channels[aux + STICKS] || null;
      show(needle, us !== null);
      if (us !== null) needle.setAttribute("transform", `translate(${at(us)} 0)`);
    }
    for (const range of ranges) {
      const us = rc?.channels[range.aux + STICKS] || null;
      blocks.current.get(range.id)?.setAttribute("data-on", String(us !== null && us >= range.from && us < range.to));
    }
  });

  let y = 22;
  const tracks: { aux: number; lanes: ReturnType<typeof lanesOf>; y: number; h: number }[] = [];
  for (const [aux, own] of [...Map.groupBy(ranges, (r) => r.aux)].sort((a, b) => a[0] - b[0])) {
    const lanes = lanesOf(own);
    const h = lanes.length * LANE;
    tracks.push({ aux, lanes, y, h });
    y += h + GAP;
  }
  return (
    <VisualFrame label={t("label", { count: tracks.length })} height={Math.max(SHORTEST, y)} note={note}>
      {tracks.length === 0 && <Label x={200} y={120}>{t("none")}</Label>}
      <g transform={`translate(0 ${Math.max(0, SHORTEST - y) / 2})`}>
        {tracks.length > 0 && [1000, 1500, 2000].map((us) => (
          <g key={us}>
            <line x1={at(us)} x2={at(us)} y1={18} y2={y - GAP} className="stroke-border-default" strokeDasharray="2 4" />
            <Label x={at(us)} y={9}>{us}</Label>
          </g>
        ))}
        {tracks.map((track) => (
          <g key={track.aux}>
            <Label x={X - 8} y={track.y + track.h / 2} anchor="end" tone="ink">{`AUX ${track.aux + 1}`}</Label>
            <rect x={X} y={track.y} width={WIDE} height={track.h} rx={5} className="fill-bg-tertiary/60" />
            {track.lanes.flatMap((lane, li) => lane.map((range) => {
              const x = at(range.from);
              const w = Math.max(3, at(range.to) - x);
              const room = Math.floor(w / 7);
              return (
                <g
                  key={range.id}
                  className="group"
                  ref={(el) => {
                    if (el) blocks.current.set(range.id, el);
                    else blocks.current.delete(range.id);
                  }}
                >
                  <title>{range.label}</title>
                  <rect x={x} y={track.y + li * LANE + 2} width={w} height={LANE - 4} rx={4} className="fill-border-strong group-data-[on=true]:fill-accent-primary/60" />
                  {room >= 3 && (
                    <Label x={x + w / 2} y={track.y + (li + 0.5) * LANE} tone="ink">
                      {range.label.length > room ? `${range.label.slice(0, room - 1)}…` : range.label}
                    </Label>
                  )}
                </g>
              );
            }))}
            <line
              ref={(el) => {
                if (el) needles.current.set(track.aux, el);
                else needles.current.delete(track.aux);
              }}
              y1={track.y - 4}
              y2={track.y + track.h + 4}
              className="stroke-text-primary"
              strokeWidth={2.5}
              strokeLinecap="round"
              style={{ display: "none" }}
            />
          </g>
        ))}
      </g>
    </VisualFrame>
  );
}
