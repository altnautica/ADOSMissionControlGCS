"use client";

/**
 * @module fc/visuals/CurveVisual
 * @description A plotted relation with named marks and a live point on it.
 * `CurvePlot` is the drawing; a page describes its own curves with it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, pulse01, show, useLive } from "./live";
import { curvePath, project, ticks, type Domain, type PlotBox } from "./plot";
import { stickChannels } from "./SticksVisual";
import type { FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

export interface PlotCurve {
  id: string;
  f: (x: number) => number;
  tone?: "accent" | "muted" | "ink" | "warn";
  dashed?: boolean;
  /** Named in a key above the plot. */
  name?: string;
}

export interface PlotMark {
  x: number;
  label: string;
  tone?: "ink" | "warn" | "crit";
}

const BOX: PlotBox = { x: 44, y: 46, w: 340, h: 196 };
/** Room for the name of a curve in the key above the plot. */
const KEY_STEP = 128;
const STROKE = { accent: "stroke-accent-primary", muted: "stroke-text-tertiary", ink: "stroke-text-primary", warn: "stroke-status-warning" };
const MARK = { ink: "stroke-text-secondary", warn: "stroke-status-warning", crit: "stroke-status-error" };

export function CurvePlot({ label, domain, xLabel, yLabel, curves, marks = [], livePoint }: {
  label: string;
  domain: Domain;
  xLabel: string;
  yLabel: string;
  curves: readonly PlotCurve[];
  marks?: readonly PlotMark[];
  /** Where the vehicle is on the plot now; null while it does not say. */
  livePoint?: () => readonly [x: number, y: number] | null;
}) {
  const dot = useRef<SVGGElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  useLive(() => {
    const at = livePoint?.() ?? null;
    show(dot.current, at !== null);
    if (note.current) note.current.hidden = at !== null;
    if (at) {
      const x = Math.max(domain.x[0], Math.min(domain.x[1], at[0]));
      const [px, py] = project(BOX, domain, x, at[1]);
      dot.current?.setAttribute("transform", `translate(${px} ${py})`);
    }
  });
  const placed = marks.flatMap((m, i) => (m.x < domain.x[0] || m.x > domain.x[1] ? [] : [{ ...m, i, at: project(BOX, domain, m.x, 0)[0] }]));
  return (
    <VisualFrame label={label} note={livePoint ? note : undefined}>
      {ticks(domain.y).map((v) => {
        const [, y] = project(BOX, domain, 0, v);
        return (
          <g key={`y${v}`}>
            <line x1={BOX.x} x2={BOX.x + BOX.w} y1={y} y2={y} className="stroke-border-default" />
            <Label x={BOX.x - 12} y={y} anchor="end">{v}</Label>
          </g>
        );
      })}
      {ticks(domain.x, 5).map((v) => {
        const [x] = project(BOX, domain, v, domain.y[0]);
        return <Label key={`x${v}`} x={x} y={BOX.y + BOX.h + 16}>{v}</Label>;
      })}
      <path d={`M${BOX.x} ${BOX.y}V${BOX.y + BOX.h}H${BOX.x + BOX.w}`} className="fill-none stroke-border-strong" />
      {placed.map(({ label: name, tone = "ink", i, at }) => (
        <line key={`${name}${i}`} x1={at} x2={at} y1={BOX.y} y2={BOX.y + BOX.h} className={MARK[tone]} strokeDasharray="4 4" />
      ))}
      {curves.map((c) => (
        <path key={c.id} d={curvePath(BOX, domain, c.f)} className={`fill-none ${STROKE[c.tone ?? "accent"]}`} strokeWidth={2.5} strokeLinejoin="round" strokeDasharray={c.dashed ? "6 5" : undefined} />
      ))}
      {placed.map(({ label: name, tone = "ink", i, at }) => {
        // Curves rise to the right, so names there stand at the foot of the plot.
        const right = at > BOX.x + BOX.w * 0.7;
        const down = 10 + (i % 3) * 15;
        return (
          <Label key={`${name}${i}`} x={at + (right ? -5 : 5)} y={right ? BOX.y + BOX.h - down : BOX.y + down} anchor={right ? "end" : "start"} tone={tone} outlined>{name}</Label>
        );
      })}
      <g ref={dot} style={{ display: "none" }}>
        <circle r={9} className="fill-text-primary/20" />
        <circle r={4.5} className="fill-text-primary" />
      </g>
      <Label x={BOX.x + BOX.w / 2} y={BOX.y + BOX.h + 34}>{xLabel}</Label>
      <Label x={BOX.x} y={BOX.y - 14} anchor="start">{yLabel}</Label>
      {curves.filter((c) => c.name).map((c, i) => (
        <g key={c.id} transform={`translate(${8 + KEY_STEP * i} 9)`}>
          <path d="M0 0h14" className={STROKE[c.tone ?? "accent"]} strokeWidth={3} strokeDasharray={c.dashed ? "4 3" : undefined} />
          <Label x={19} y={0} anchor="start">{c.name}</Label>
        </g>
      ))}
    </VisualFrame>
  );
}

/** Thrust against throttle after ArduPilot's or PX4's linearisation. */
export function ThrustCurveVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.thrust");
  const expo = firstOf(values, "MOT_THST_EXPO", "Q_M_THST_EXPO", "THR_MDL_FAC")?.value ?? 0;
  const marks: PlotMark[] = [
    { name: ["MOT_SPIN_ARM", "Q_M_SPIN_ARM"], key: "arm" },
    { name: ["MOT_SPIN_MIN", "Q_M_SPIN_MIN"], key: "min" },
    { name: ["MOT_THST_HOVER", "Q_M_THST_HOVER", "MPC_THR_HOVER"], key: "hover" },
    { name: ["MOT_SPIN_MAX", "Q_M_SPIN_MAX"], key: "max" },
  ].flatMap(({ name, key }) => {
    const v = firstOf(values, ...name);
    return v ? [{ x: v.value * 100, label: t(key) }] : [];
  });
  return (
    <CurvePlot
      label={t("label", { expo: expo.toFixed(2) })}
      domain={{ x: [0, 100], y: [0, 100] }}
      xLabel={t("throttle")}
      yLabel={t("thrust")}
      curves={[
        { id: "linear", f: (x) => x, tone: "muted" },
        { id: "thrust", f: (x) => ((1 - expo) * (x / 100) + expo * (x / 100) ** 2) * 100 },
      ]}
      marks={marks}
    />
  );
}

/** iNav: what the sensitivity at the centre and the end do to a steady stick. */
export function StickFeelVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.stickFeel");
  const { firmware } = useVehicle();
  const center = values.get("rate_dynamics_center_sensitivity") ?? 100;
  const end = values.get("rate_dynamics_end_sensitivity") ?? 100;
  const shape = (x: number) => (x * ((100 - x) * center + x * end)) / 10_000;
  const roll = stickChannels(values, firmware).roll;
  return (
    <CurvePlot
      label={t("label", { center, end })}
      domain={{ x: [0, 100], y: [0, Math.max(100, end)] }}
      xLabel={t("stick")}
      yLabel={t("rate")}
      curves={[
        { id: "linear", f: (x) => x, tone: "muted", name: t("plain") },
        { id: "shaped", f: shape, name: t("shaped") },
      ]}
      livePoint={() => {
        const us = live("rc")?.channels[roll - 1];
        if (!us) return null;
        const x = Math.abs(pulse01(us) * 2 - 1) * 100;
        return [x, shape(x)];
      }}
    />
  );
}

/** iNav: how far a copter may lean to stop, by how fast it is going. */
export function BrakingVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.braking");
  const metresPerSecond = (name: string) => (values.get(name) ?? 0) / 100;
  const start = metresPerSecond("nav_mc_braking_speed_threshold");
  const done = metresPerSecond("nav_mc_braking_disengage_speed");
  const boost = metresPerSecond("nav_mc_braking_boost_speed_threshold");
  const boostDone = metresPerSecond("nav_mc_braking_boost_disengage_speed");
  const boosted = values.get("nav_mc_braking_bank_angle") ?? 0;
  const normal = values.get("nav_mc_bank_angle") ?? 0;
  const boosting = (values.get("nav_mc_braking_boost_factor") ?? 0) > 0;
  const top = Math.max(10, start * 1.5, boost * 1.5);
  return (
    <CurvePlot
      label={t("label", { start: start.toFixed(1), done: done.toFixed(1), boost: boost.toFixed(1) })}
      domain={{ x: [0, Math.ceil(top)], y: [0, Math.max(45, boosted + 5, normal + 5)] }}
      xLabel={t("speed")}
      yLabel={t("lean")}
      curves={[{ id: "lean", f: (v) => (v < done ? 0 : boosting && v >= boostDone ? Math.max(boosted, normal) : normal) }]}
      marks={[
        { x: done, label: t("done") },
        { x: start, label: t("start"), tone: "warn" },
        ...(boosting ? [{ x: boost, label: t("boost"), tone: "crit" as const }] : []),
      ]}
      livePoint={() => {
        const speed = live("vfr")?.groundspeed;
        const attitude = live("attitude");
        return speed === undefined || !attitude ? null : [speed, Math.max(Math.abs(attitude.roll), Math.abs(attitude.pitch))];
      }}
    />
  );
}
