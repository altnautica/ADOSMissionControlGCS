"use client";

/**
 * @module fc/visuals/SpeedRampVisual
 * @description Speed against time for one leg: how the vehicle gathers speed, cruises and
 * brakes with the limits it has, and the distance that takes. A line marks
 * its ground speed now.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { live, show, useLive, write } from "./live";
import { curvePath, project, ticks, type Domain, type PlotBox } from "./plot";
import type { FcValues, FcVisualProps } from "./types";
import { Label, VisualFrame, shown } from "./VisualFrame";


export interface SpeedRamp {
  cruise: number;
  /** Null when the vehicle sets no limit of its own. */
  accel: number | null;
  decel: number | null;
  jerk: number | null;
}

/** The first of the names that sets a limit; 0 and below mean "no limit" on every firmware here. */
const limit = (values: FcValues, ...names: string[]): number | null => {
  for (const name of names) {
    const v = values.get(name);
    if (v !== undefined && v > 0) return v;
  }
  return null;
};

export function speedRamp(values: FcValues): SpeedRamp | null {
  const cruise = limit(values, "MPC_XY_CRUISE", "CRUISE_SPEED", "WP_SPD", "RO_SPEED_LIM", "RO_MAX_THR_SPEED");
  if (cruise === null) return null;
  const accel = limit(values, "MPC_ACC_HOR", "ATC_ACCEL_MAX", "WP_ACC", "RO_ACCEL_LIM");
  return {
    cruise,
    accel,
    decel: limit(values, "ATC_DECEL_MAX", "RO_DECEL_LIM") ?? accel,
    jerk: limit(values, "MPC_JERK_AUTO", "WP_JERK", "RO_JERK_LIM"),
  };
}

/** Seconds from standing to `speed`, with the acceleration itself built up at `jerk`. */
export function rampTime(speed: number, accel: number, jerk: number | null): number {
  if (jerk === null) return speed / accel;
  const reached = Math.min(accel, Math.sqrt(speed * jerk));
  return speed / reached + reached / jerk;
}

/** Speed `t` seconds into that ramp. */
export function rampSpeed(t: number, speed: number, accel: number, jerk: number | null): number {
  const whole = rampTime(speed, accel, jerk);
  if (t <= 0) return 0;
  if (t >= whole) return speed;
  if (jerk === null) return accel * t;
  const reached = Math.min(accel, Math.sqrt(speed * jerk));
  const build = reached / jerk;
  if (t < build) return (jerk * t * t) / 2;
  if (t > whole - build) return speed - (jerk * (whole - t) ** 2) / 2;
  return (reached * build) / 2 + reached * (t - build);
}

const BOX: PlotBox = { x: 44, y: 40, w: 340, h: 190 };
/** Share of the drawing the cruise takes, so both ramps stay readable. */
const CRUISE_SHARE = 0.3;

export function SpeedRampVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.ramp");
  const ramp = speedRamp(values);
  const line = useRef<SVGLineElement>(null);
  const now = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const top = (ramp?.cruise ?? 10) * 1.25;

  useLive(() => {
    const speed = live("vfr")?.groundspeed ?? null;
    if (note.current) note.current.hidden = speed !== null;
    // Faster than the drawing goes: the number says it, and a line at the top edge would read as a limit.
    const drawn = speed !== null && speed <= top;
    show(line.current, drawn);
    if (drawn) {
      const y = String(project(BOX, { x: [0, 1], y: [0, top] }, 0, speed)[1]);
      line.current?.setAttribute("y1", y);
      line.current?.setAttribute("y2", y);
    }
    write(now.current, shown(speed, "m/s", 1));
  });

  const start = ramp?.accel ? rampTime(ramp.cruise, ramp.accel, ramp.jerk) : 0;
  const stop = ramp?.decel ? rampTime(ramp.cruise, ramp.decel, ramp.jerk) : 0;
  const cruise = Math.max((start + stop) * (CRUISE_SHARE / (1 - CRUISE_SHARE)), 1);
  const end = start + cruise + stop;
  const domain: Domain = { x: [0, end], y: [0, top] };
  const speed = (s: number) => {
    if (!ramp) return NaN;
    if (s < start) return rampSpeed(s, ramp.cruise, ramp.accel!, ramp.jerk);
    if (s > end - stop) return rampSpeed(end - s, ramp.cruise, ramp.decel!, ramp.jerk);
    return ramp.cruise;
  };
  const at = (s: number) => project(BOX, domain, s, 0)[0];
  const leg = (from: number, seconds: number, key: string) => ramp && seconds > 0 && (
    <g key={key}>
      <Label x={at(from + seconds / 2)} y={BOX.y + BOX.h + 16} tone="ink">{`${seconds.toFixed(1)} s`}</Label>
      <Label x={at(from + seconds / 2)} y={BOX.y + BOX.h + 32}>{t(key, { m: Math.round((ramp.cruise * seconds) / 2) })}</Label>
    </g>
  );
  return (
    <VisualFrame label={t("label", { speed: shown(ramp?.cruise, "m/s", 1), start: start.toFixed(1), stop: stop.toFixed(1) })} note={note}>
      {ticks(domain.y).map((v) => {
        const y = project(BOX, domain, 0, v)[1];
        return (
          <g key={v}>
            <line x1={BOX.x} x2={BOX.x + BOX.w} y1={y} y2={y} className="stroke-border-default" />
            <Label x={BOX.x - 6} y={y} anchor="end" size={10}>{v}</Label>
          </g>
        );
      })}
      {ramp ? (
        <>
          <path d={`${curvePath(BOX, domain, speed)}V${BOX.y + BOX.h}H${BOX.x}z`} className="fill-accent-primary/15" />
          <path d={curvePath(BOX, domain, speed)} className="fill-none stroke-accent-primary" strokeWidth={2.5} strokeLinejoin="round" />
          <Label x={at(start + cruise / 2)} y={project(BOX, domain, 0, ramp.cruise)[1] - 12} tone="ink" size={13} bold>{shown(ramp.cruise, "m/s", 1)}</Label>
        </>
      ) : <Label x={BOX.x + BOX.w / 2} y={BOX.y + BOX.h / 2}>{t("notReported")}</Label>}
      {leg(0, start, "start")}
      {leg(end - stop, stop, "stop")}
      <line ref={line} x1={BOX.x} x2={BOX.x + BOX.w} className="stroke-text-primary" strokeWidth={1.5} strokeDasharray="6 4" style={{ display: "none" }} />
      <Label x={BOX.x} y={14} anchor="start">{t("unit")}</Label>
      <Label x={BOX.x + BOX.w - 62} y={14} anchor="end">{t("now")}</Label>
      <Label x={BOX.x + BOX.w} y={14} anchor="end" tone="ink" textRef={now} />
    </VisualFrame>
  );
}
