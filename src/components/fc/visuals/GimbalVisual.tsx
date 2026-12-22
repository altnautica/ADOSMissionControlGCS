"use client";

/**
 * @module fc/visuals/GimbalVisual
 * @description Each gimbal axis as a dial: the arc it may move through and
 * where it points now.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, show, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const R = 48;
const AXES = [
  { key: "roll", min: ["MNT1_ROLL_MIN"], max: ["MNT1_ROLL_MAX"], full: ["MNT_RANGE_ROLL"], zero: -90 },
  { key: "pitch", min: ["MNT1_PITCH_MIN", "MNT_MIN_PITCH"], max: ["MNT1_PITCH_MAX", "MNT_MAX_PITCH"], full: ["MNT_RANGE_PITCH"], zero: 0 },
  { key: "yaw", min: ["MNT1_YAW_MIN"], max: ["MNT1_YAW_MAX"], full: ["MNT_RANGE_YAW"], zero: -90 },
] as const;

const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
};

export function GimbalVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.gimbal");
  const hands = useRef<(SVGGElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  useLive(() => {
    const g = live("gimbal");
    if (note.current) note.current.hidden = g !== null;
    AXES.forEach(({ key, zero }, i) => {
      const v = g?.[key];
      show(hands.current[i], v !== undefined);
      // Pitch is drawn from the side, so nose-up turns the hand upward.
      if (v !== undefined) hands.current[i]?.setAttribute("transform", `rotate(${zero + (key === "pitch" ? -v : v)})`);
      write(numbers.current[i], shown(v, "°"));
    });
  });
  return (
    <VisualFrame label={t("label")} note={note} height={250}>
      {AXES.map((axis, i) => {
        const full = firstOf(values, ...axis.full)?.value;
        const min = firstOf(values, ...axis.min)?.value ?? (full === undefined ? null : -full / 2);
        const max = firstOf(values, ...axis.max)?.value ?? (full === undefined ? null : full / 2);
        const sign = axis.key === "pitch" ? -1 : 1;
        const known = min !== null && max !== null && max > min;
        const whole = known && max - min >= 360;
        const a = known ? axis.zero + sign * min : 0;
        const b = known ? axis.zero + sign * max : 0;
        const [from, to] = a < b ? [a, b] : [b, a];
        return (
          <g key={axis.key} transform={`translate(${70 + i * 130} 100)`}>
            <circle r={R} className="fill-bg-tertiary/60 stroke-border-strong" />
            {whole && <circle r={R} className="fill-accent-primary/20 stroke-accent-primary" strokeWidth={2} />}
            {known && !whole && (
              <path d={`M0 0L${point(from, R)}A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, R)}z`} className="fill-accent-primary/20 stroke-accent-primary" strokeWidth={2} strokeLinejoin="round" />
            )}
            <g ref={(el) => { hands.current[i] = el; }} style={{ display: "none" }}>
              <path d={`M0 0H${R - 6}`} className="stroke-text-primary" strokeWidth={3.5} strokeLinecap="round" />
            </g>
            <circle r={5} className="fill-text-primary" />
            <Label x={0} y={R + 22} tone="ink" size={16} bold textRef={(el) => { numbers.current[i] = el; }} />
            <Label x={0} y={R + 40}>{t(axis.key)}</Label>
            <Label x={0} y={R + 56} size={10}>{known ? `${min}° … ${max}°` : t("noLimits")}</Label>
          </g>
        );
      })}
    </VisualFrame>
  );
}
