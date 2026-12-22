"use client";

/**
 * @module fc/visuals/CurveVisual
 * @description A plotted relation with named marks and a live point on it.
 * `CurvePlot` is the drawing; a page describes its own curves with it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useLive, show } from "./live";
import { curvePath, project, ticks, type Domain, type PlotBox } from "./plot";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

export interface PlotCurve {
  id: string;
  f: (x: number) => number;
  tone?: "accent" | "muted" | "warn";
}

export interface PlotMark {
  x: number;
  label: string;
  tone?: "ink" | "warn" | "crit";
}

const BOX: PlotBox = { x: 44, y: 22, w: 340, h: 218 };
const STROKE = { accent: "stroke-accent-primary", muted: "stroke-text-tertiary", warn: "stroke-status-warning" };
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
  return (
    <VisualFrame label={label} note={livePoint ? note : undefined}>
      {ticks(domain.y).map((v) => {
        const [, y] = project(BOX, domain, 0, v);
        return (
          <g key={`y${v}`}>
            <line x1={BOX.x} x2={BOX.x + BOX.w} y1={y} y2={y} className="stroke-border-default" />
            <Label x={BOX.x - 6} y={y} anchor="end" size={10}>{v}</Label>
          </g>
        );
      })}
      {ticks(domain.x, 5).map((v) => {
        const [x] = project(BOX, domain, v, domain.y[0]);
        return <Label key={`x${v}`} x={x} y={BOX.y + BOX.h + 12} size={10}>{v}</Label>;
      })}
      <path d={`M${BOX.x} ${BOX.y}V${BOX.y + BOX.h}H${BOX.x + BOX.w}`} className="fill-none stroke-border-strong" />
      {marks.map((m, i) => {
        if (m.x < domain.x[0] || m.x > domain.x[1]) return null;
        const [x] = project(BOX, domain, m.x, 0);
        const right = x > BOX.x + BOX.w * 0.7;
        return (
          <g key={`${m.label}${i}`}>
            <line x1={x} x2={x} y1={BOX.y} y2={BOX.y + BOX.h} className={MARK[m.tone ?? "ink"]} strokeDasharray="4 4" />
            <Label x={x + (right ? -5 : 5)} y={BOX.y + 8 + (i % 3) * 14} anchor={right ? "end" : "start"} tone={m.tone ?? "ink"} size={10}>{m.label}</Label>
          </g>
        );
      })}
      {curves.map((c) => (
        <path key={c.id} d={curvePath(BOX, domain, c.f)} className={`fill-none ${STROKE[c.tone ?? "accent"]}`} strokeWidth={2.5} strokeLinejoin="round" />
      ))}
      <g ref={dot} style={{ display: "none" }}>
        <circle r={9} className="fill-text-primary/20" />
        <circle r={4.5} className="fill-text-primary" />
      </g>
      <Label x={BOX.x + BOX.w} y={BOX.y + BOX.h + 32} anchor="end">{xLabel}</Label>
      <Label x={BOX.x} y={9} anchor="start">{yLabel}</Label>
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
