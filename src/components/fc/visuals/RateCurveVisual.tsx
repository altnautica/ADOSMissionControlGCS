"use client";

/**
 * @module fc/visuals/RateCurveVisual
 * @description Turn rate against stick for each axis, with the stick where it
 * is now. Betaflight's rate models come from the shared rate arithmetic;
 * ArduPilot's, PX4's and iNav's curves are drawn from their own settings.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { applyRates } from "@/lib/fc/bf-rates";
import { live, pulse01, show, useLive, write } from "./live";
import { curvePath, project, ticks, type Domain, type PlotBox } from "./plot";
import { stickChannels } from "./SticksVisual";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

export interface RateAxis {
  axis: "roll" | "pitch" | "yaw";
  /** Degrees a second at stick `x`, -1..1. */
  rate: (x: number) => number;
}

/** Cubic expo towards the full rate: iNav and ArduSub, and the plain line of a wing. */
const cubicCurve = (max: number, expo: number) => (x: number) => max * (expo * x ** 3 + (1 - expo) * x);
/** ArduCopter from this expo on ignores it. */
const COPTER_EXPO_LIMIT = 0.95;
const copterCurve = (max: number, expo: number) => (x: number) =>
  max * (expo < COPTER_EXPO_LIMIT ? ((1 - expo) * x) / (1 - expo * Math.abs(x)) : x);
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
  const model = v("BF_RATES_TYPE");
  if (model !== undefined) {
    const betaflight = (axis: RateAxis["axis"], rc: string, expo: string, sup: string, limit: string): RateAxis => {
      const rates = { rcRate: v(rc) ?? 0, expo: v(expo) ?? 0, superRate: v(sup) ?? 0, rateLimit: v(limit) ?? 1998 };
      return { axis, rate: (x) => applyRates(model, rates, x) };
    };
    return [
      betaflight("roll", "BF_RC_RATE", "BF_RC_EXPO", "BF_ROLL_RATE", "BF_ROLL_RATE_LIMIT"),
      betaflight("pitch", "BF_RC_PITCH_RATE", "BF_RC_PITCH_EXPO", "BF_PITCH_RATE", "BF_PITCH_RATE_LIMIT"),
      betaflight("yaw", "BF_RC_YAW_RATE", "BF_RC_YAW_EXPO", "BF_YAW_RATE", "BF_YAW_RATE_LIMIT"),
    ];
  }
  // iNav stores tens of degrees a second and expo as a percentage.
  const inav = v("roll_rate");
  if (inav !== undefined) {
    const expo = (v("rc_expo") ?? 0) / 100;
    return [
      { axis: "roll", rate: cubicCurve(inav * 10, expo) },
      { axis: "pitch", rate: cubicCurve((v("pitch_rate") ?? inav) * 10, expo) },
      { axis: "yaw", rate: cubicCurve((v("yaw_rate") ?? inav) * 10, (v("rc_yaw_expo") ?? 0) / 100) },
    ];
  }
  const wing = v("FW_ACRO_X_MAX");
  if (wing !== undefined) {
    return [
      { axis: "roll", rate: cubicCurve(wing, 0) },
      { axis: "pitch", rate: cubicCurve(v("FW_ACRO_Y_MAX") ?? wing, 0) },
      ...(v("FW_ACRO_Z_MAX") === undefined ? [] : [{ axis: "yaw" as const, rate: cubicCurve(v("FW_ACRO_Z_MAX")!, 0) }]),
    ];
  }
  // ArduSub: the gain turns the full 45 degree stick into a rate.
  const subGain = v("ACRO_RP_P");
  if (subGain !== undefined) {
    const expo = v("ACRO_EXPO") ?? 0;
    return [
      { axis: "roll", rate: cubicCurve(45 * subGain, expo) },
      { axis: "pitch", rate: cubicCurve(45 * subGain, expo) },
      { axis: "yaw", rate: cubicCurve(45 * (v("ACRO_YAW_P") ?? subGain), expo) },
    ];
  }
  const rp = firstOf(values, "ACRO_RP_RATE", "ACRO_ROLL_RATE")?.value;
  if (rp === undefined) return [];
  const pitch = v("ACRO_PITCH_RATE") ?? rp;
  const yaw = firstOf(values, "ACRO_Y_RATE", "ACRO_YAW_RATE")?.value;
  return [
    { axis: "roll", rate: copterCurve(rp, v("ACRO_RP_EXPO") ?? 0) },
    { axis: "pitch", rate: copterCurve(pitch, v("ACRO_RP_EXPO") ?? 0) },
    ...(yaw === undefined ? [] : [{ axis: "yaw" as const, rate: copterCurve(yaw, v("ACRO_Y_EXPO") ?? 0) }]),
  ];
}

const BOX: PlotBox = { x: 48, y: 42, w: 336, h: 208 };
const TONE = { roll: "stroke-accent-primary", pitch: "stroke-status-success", yaw: "stroke-status-warning" };
const DOT = { roll: "fill-accent-primary", pitch: "fill-status-success", yaw: "fill-status-warning" };

export function RateCurves({ axes, values }: { axes: readonly RateAxis[]; values: FcValues }) {
  const t = useTranslations("fcVisuals.rates");
  const dots = useRef<(SVGCircleElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  const top = Math.max(100, ...axes.map((a) => Math.abs(a.rate(1))));
  const domain: Domain = { x: [-1, 1], y: [-top, top] };
  const map = stickChannels(values, useVehicle().firmware);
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
  const paths = axes.map((a) => curvePath(BOX, domain, a.rate));
  /** Dashes for a curve that runs exactly over earlier ones, so that each of them shows in the gaps. */
  const dashes = (i: number) => {
    const under = paths.slice(0, i).filter((path) => path === paths[i]).length;
    return under === 0 ? undefined : `${24 - 8 * under} ${8 * under}`;
  };
  return (
    <VisualFrame label={t("label", { max: Math.round(top) })} note={note}>
      {ticks(domain.y).map((v) => {
        const [, y] = project(BOX, domain, 0, v);
        return (
          <g key={v}>
            <line x1={BOX.x} x2={BOX.x + BOX.w} y1={y} y2={y} className={v === 0 ? "stroke-border-strong" : "stroke-border-default"} />
            <Label x={BOX.x - 6} y={y} anchor="end">{v}</Label>
          </g>
        );
      })}
      <line x1={BOX.x + BOX.w / 2} x2={BOX.x + BOX.w / 2} y1={BOX.y} y2={BOX.y + BOX.h} className="stroke-border-strong" />
      {axes.map((a, i) => (
        <g key={a.axis}>
          <path d={paths[i]} className={`fill-none ${TONE[a.axis]}`} strokeWidth={2.5} strokeDasharray={dashes(i)} />
          <circle ref={(el) => { dots.current[i] = el; }} r={6} className={DOT[a.axis]} style={{ display: "none" }} />
          <path d={`M${BOX.x + i * 112} 11h14`} className={TONE[a.axis]} strokeWidth={3} />
          <Label x={BOX.x + 20 + i * 112} y={11} anchor="start">{t(a.axis)}</Label>
          <Label x={BOX.x + 20 + i * 112} y={27} anchor="start" tone="ink" textRef={(el) => { numbers.current[i] = el; }} />
        </g>
      ))}
      <Label x={BOX.x + BOX.w} y={BOX.y + BOX.h + 16} anchor="end">{t("stick")}</Label>
    </VisualFrame>
  );
}

export function RateCurveVisual({ values }: FcVisualProps) {
  return <RateCurves axes={rateAxes(values)} values={values} />;
}
