"use client";

/**
 * @module fc/visuals/RateCurveVisual
 * @description Turn rate against stick for each axis, with the stick where it
 * is now. Betaflight's rate models come from the shared rate arithmetic;
 * ArduPilot's and PX4's acro curves are drawn from their own settings.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, pulse01, show, useLive, write } from "./live";
import { curvePath, project, ticks, type Domain, type PlotBox } from "./plot";
import { stickChannels } from "./SticksVisual";
import type { FcValues, FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

export interface RateAxis {
  axis: "roll" | "pitch" | "yaw";
  /** Degrees a second at stick `x`, -1..1. */
  rate: (x: number) => number;
}

/** ArduPilot: cubic expo towards the full rate. */
const apCurve = (max: number, expo: number) => (x: number) => max * (expo * x ** 3 + (1 - expo) * x);
/** PX4: expo, then super expo that sharpens the ends. */
const px4Curve = (max: number, expo: number, sup: number) => (x: number) => {
  const e = (1 - expo) * x + expo * x ** 3;
  return (max * e * (1 - sup)) / (1 - Math.abs(x) * sup);
};

export function rateAxes(values: FcValues): RateAxis[] {
  const v = (name: string) => values.get(name);
  const px4 = v("MC_ACRO_R_MAX");
  if (px4 !== undefined) {
    const rp = [v("MC_ACRO_EXPO") ?? 0, v("MC_ACRO_SUPEXPO") ?? 0] as const;
    return [
      { axis: "roll", rate: px4Curve(px4, ...rp) },
      { axis: "pitch", rate: px4Curve(v("MC_ACRO_P_MAX") ?? px4, ...rp) },
      { axis: "yaw", rate: px4Curve(v("MC_ACRO_Y_MAX") ?? px4, v("MC_ACRO_EXPO_Y") ?? 0, v("MC_ACRO_SUPEXPOY") ?? 0) },
    ];
  }
  const rp = firstOf(values, "ACRO_RP_RATE", "ACRO_ROLL_RATE")?.value;
  if (rp === undefined) return [];
  const pitch = v("ACRO_PITCH_RATE") ?? rp;
  return [
    { axis: "roll", rate: apCurve(rp, v("ACRO_RP_EXPO") ?? 0) },
    { axis: "pitch", rate: apCurve(pitch, v("ACRO_RP_EXPO") ?? 0) },
    ...(v("ACRO_Y_RATE") === undefined ? [] : [{ axis: "yaw" as const, rate: apCurve(v("ACRO_Y_RATE")!, v("ACRO_Y_EXPO") ?? 0) }]),
  ];
}

const BOX: PlotBox = { x: 48, y: 26, w: 336, h: 220 };
const TONE = { roll: "stroke-accent-primary", pitch: "stroke-status-success", yaw: "stroke-status-warning" };
const DOT = { roll: "fill-accent-primary", pitch: "fill-status-success", yaw: "fill-status-warning" };

export function RateCurves({ axes, values }: { axes: readonly RateAxis[]; values: FcValues }) {
  const t = useTranslations("fcVisuals.rates");
  const dots = useRef<(SVGCircleElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  const top = Math.max(100, ...axes.map((a) => Math.abs(a.rate(1))));
  const domain: Domain = { x: [-1, 1], y: [-top, top] };
  const map = stickChannels(values);
  useLive(() => {
    const rc = live("rc");
    if (note.current) note.current.hidden = rc !== null;
    axes.forEach((a, i) => {
      const us = rc?.channels[map[a.axis] - 1] || null;
      show(dots.current[i], us !== null);
      if (us === null) return write(numbers.current[i], `${Math.round(a.rate(1))}°/s`);
      const x = pulse01(us) * 2 - 1;
      const [px, py] = project(BOX, domain, x, a.rate(x));
      dots.current[i]?.setAttribute("cx", String(px));
      dots.current[i]?.setAttribute("cy", String(py));
      write(numbers.current[i], `${Math.round(a.rate(x))}°/s`);
    });
  });
  return (
    <VisualFrame label={t("label", { max: Math.round(top) })} note={note}>
      {ticks(domain.y).map((v) => {
        const [, y] = project(BOX, domain, 0, v);
        return (
          <g key={v}>
            <line x1={BOX.x} x2={BOX.x + BOX.w} y1={y} y2={y} className={v === 0 ? "stroke-border-strong" : "stroke-border-default"} />
            <Label x={BOX.x - 6} y={y} anchor="end" size={10}>{v}</Label>
          </g>
        );
      })}
      <line x1={BOX.x + BOX.w / 2} x2={BOX.x + BOX.w / 2} y1={BOX.y} y2={BOX.y + BOX.h} className="stroke-border-strong" />
      {axes.map((a, i) => (
        <g key={a.axis}>
          <path d={curvePath(BOX, domain, a.rate)} className={`fill-none ${TONE[a.axis]}`} strokeWidth={2.5} />
          <circle ref={(el) => { dots.current[i] = el; }} r={6} className={DOT[a.axis]} style={{ display: "none" }} />
          <path d={`M${BOX.x + i * 112} 11h14`} className={TONE[a.axis]} strokeWidth={3} />
          <Label x={BOX.x + 20 + i * 112} y={11} anchor="start">{t(a.axis)}</Label>
          <Label x={BOX.x + 60 + i * 112} y={11} anchor="start" tone="ink" textRef={(el) => { numbers.current[i] = el; }} />
        </g>
      ))}
      <Label x={BOX.x + BOX.w} y={BOX.y + BOX.h + 16} anchor="end">{t("stick")}</Label>
    </VisualFrame>
  );
}

export function RateCurveVisual({ values }: FcVisualProps) {
  return <RateCurves axes={rateAxes(values)} values={values} />;
}
