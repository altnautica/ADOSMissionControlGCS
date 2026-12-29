"use client";

/**
 * @module fc/visuals/FilterVisual
 * @description How much of each vibration frequency reaches the controller,
 * computed from the low-pass and notch settings, with the vibration the
 * vehicle measures beside it where its firmware reports that.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, live, show, useLive, write } from "./live";
import { curvePath, lowPassGain, notchGain, project, ticks, toDb, type Domain, type PlotBox } from "./plot";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame } from "./VisualFrame";

export interface NotchSpec {
  centre: number;
  bandwidth: number;
  depthDb: number;
}

export interface FilterSpec {
  lowPass: number[];
  notches: NotchSpec[];
}

/** PX4, Betaflight and iNav notches are full depth; drawn to this floor. */
const DEEP_DB = 40;
const MAX_HARMONIC = 8;

export function filterSpec(values: FcValues): FilterSpec {
  const v = (name: string) => values.get(name) ?? 0;
  const lowPass = [
    v("INS_GYRO_FILTER"), v("IMU_GYRO_CUTOFF"),
    // A dynamic low-pass replaces the fixed one and passes least at idle.
    v("BF_GYRO_LPF_DYN_MIN_HZ") || v("BF_GYRO_LPF_HZ"), v("BF_GYRO_LPF2_HZ"),
    v("gyro_filter_mode") === 2 ? v("gyro_dyn_lpf_min_hz") : v("gyro_main_lpf_hz"), v("gyro_anti_aliasing_lpf_hz"),
  ].filter((hz) => hz > 0);
  const notches: NotchSpec[] = [];
  for (const p of ["INS_HNTCH", "INS_HNTC2", "INS_HNTC3", "INS_HNTC4"]) {
    if (v(`${p}_ENABLE`) !== 1) continue;
    const harmonics = v(`${p}_HMNCS`);
    for (let i = 0; i < MAX_HARMONIC; i++) {
      if (!(harmonics & (1 << i))) continue;
      const n = i + 1;
      notches.push({ centre: v(`${p}_FREQ`) * n, bandwidth: v(`${p}_BW`) * n, depthDb: v(`${p}_ATT`) });
    }
  }
  for (const n of [0, 1]) {
    const centre = v(`IMU_GYRO_NF${n}_FRQ`);
    if (centre > 0) notches.push({ centre, bandwidth: v(`IMU_GYRO_NF${n}_BW`), depthDb: DEEP_DB });
  }
  for (const p of ["BF_GYRO_NOTCH", "BF_GYRO_NOTCH2"]) {
    const centre = v(`${p}_HZ`);
    const cutoff = v(`${p}_CUTOFF`);
    // Betaflight names the lower -3 dB edge; the width follows from both.
    if (centre > cutoff && cutoff > 0) notches.push({ centre, bandwidth: (centre ** 2 - cutoff ** 2) / cutoff, depthDb: DEEP_DB });
  }
  return { lowPass, notches };
}

const BESIDE_BARS: PlotBox = { x: 40, y: 22, w: 268, h: 218 };
const ALONE: PlotBox = { ...BESIDE_BARS, w: 340 };
const VIBE_FULL = 60;

export function FilterVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.filter");
  const { firmware } = useVehicle();
  // Betaflight and iNav have no message for it.
  const measures = firmware !== "betaflight" && firmware !== "inav";
  const BOX = measures ? BESIDE_BARS : ALONE;
  const { lowPass, notches } = filterSpec(values);
  const bars = useRef<(SVGRectElement | null)[]>([]);
  const numbers = useRef<(SVGTextElement | null)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  const top = Math.max(200, ...lowPass.map((f) => f * 2), ...notches.map((n) => n.centre * 1.3));
  const domain: Domain = { x: [0, Math.ceil(top / 50) * 50], y: [-DEEP_DB, 0] };
  const gain = (f: number) =>
    toDb(lowPass.reduce((g, hz) => g * lowPassGain(f, hz), 1) * notches.reduce((g, n) => g * notchGain(f, n.centre, n.bandwidth, n.depthDb), 1));

  useLive(() => {
    const vib = live("vibration");
    if (note.current) note.current.hidden = vib !== null;
    [vib?.vibrationX, vib?.vibrationY, vib?.vibrationZ].forEach((value, i) => {
      const bar = bars.current[i];
      show(bar, value !== undefined);
      if (bar && value !== undefined) {
        const h = clamp01(value / VIBE_FULL) * BOX.h;
        bar.setAttribute("y", String(BOX.y + BOX.h - h));
        bar.setAttribute("height", String(h));
        bar.setAttribute("data-level", value >= VIBE_FULL ? "bad" : value >= VIBE_FULL / 2 ? "warn" : "ok");
      }
      // The note of the drawing says that nothing arrives.
      write(numbers.current[i], value === undefined ? "" : value.toFixed(0));
    });
  });

  return (
    <VisualFrame label={t("label", { lowPass: lowPass.join(", ") || "—", count: notches.length })} note={measures ? note : undefined}>
      {ticks(domain.y).map((v) => {
        const [, y] = project(BOX, domain, 0, v);
        return (
          <g key={v}>
            <line x1={BOX.x} x2={BOX.x + BOX.w} y1={y} y2={y} className="stroke-border-default" />
            <Label x={BOX.x - 5} y={y} anchor="end">{v}</Label>
          </g>
        );
      })}
      {ticks(domain.x).map((v) => <Label key={v} x={project(BOX, domain, v, 0)[0]} y={BOX.y + BOX.h + 14}>{v}</Label>)}
      <path d={`${curvePath(BOX, domain, gain)}V${BOX.y + BOX.h}H${BOX.x}z`} className="fill-accent-primary/15" />
      <path d={curvePath(BOX, domain, gain)} className="fill-none stroke-accent-primary" strokeWidth={2.5} strokeLinejoin="round" />
      <Label x={BOX.x} y={9} anchor="start">{t("passed")}</Label>
      <Label x={BOX.x + BOX.w} y={BOX.y + BOX.h + 32} anchor="end">{t("frequency")}</Label>
      {measures && <Label x={396} y={9} anchor="end">{t("vibration")}</Label>}
      {measures && ["X", "Y", "Z"].map((axis, i) => (
        <g key={axis}>
          <rect x={328 + i * 22} y={BOX.y} width={16} height={BOX.h} rx={3} className="fill-bg-tertiary" />
          <rect
            ref={(el) => { bars.current[i] = el; }}
            x={328 + i * 22}
            width={16}
            rx={3}
            className="fill-status-success data-[level=bad]:fill-status-error data-[level=warn]:fill-status-warning"
            style={{ display: "none" }}
          />
          <Label x={336 + i * 22} y={BOX.y + BOX.h + 14}>{axis}</Label>
          <Label x={336 + i * 22} y={BOX.y + BOX.h + 30} tone="ink" textRef={(el) => { numbers.current[i] = el; }} />
        </g>
      ))}
    </VisualFrame>
  );
}
