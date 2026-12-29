"use client";

/**
 * @module fc/visuals/GlidePolarVisual
 * @description How fast the glider sinks at each airspeed, straight and in the thermal
 * turn, against the lift that starts a climb.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { CurvePlot, type PlotMark } from "./CurveVisual";
import { live } from "./live";
import type { FcVisualProps } from "./types";


export interface GlidePolar {
  cd0: number;
  b: number;
  k: number;
}

/** Sink in m/s at an airspeed and bank, from ArduPilot's own drag polar. */
export function sinkRate({ cd0, b, k }: GlidePolar, airspeed: number, bankDeg = 0): number {
  if (!(airspeed > 0) || !(k > 0)) return NaN;
  const lift = k / (airspeed * airspeed);
  const load = Math.cos((bankDeg * Math.PI) / 180);
  return airspeed * (cd0 / lift + (b * lift) / (load * load));
}

/** Sink this many times the smallest one ends the drawing. */
const STEEP = 4;

function steepFrom(polar: GlidePolar, slow: number, limit: number): number {
  let least = Infinity;
  for (let v = slow; v < limit; v += 0.5) {
    const sink = sinkRate(polar, v);
    least = Math.min(least, sink);
    if (sink > least * STEEP) return v;
  }
  return limit;
}

export function GlidePolarVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.polar");
  const [cd0, b, k] = ["SOAR_POLAR_CD0", "SOAR_POLAR_B", "SOAR_POLAR_K"].map((name) => values.get(name));
  const polar = cd0 !== undefined && b !== undefined && k !== undefined ? { cd0, b, k } : null;
  const bank = values.get("SOAR_THML_BANK") ?? 0;
  const trigger = values.get("SOAR_VSPEED");
  // The plane's own speed range, or the range a small glider flies.
  const slow = values.get("AIRSPEED_MIN") || 7;
  const limit = values.get("AIRSPEED_MAX") || 25;
  // Beyond this the glider dives; drawing it would flatten the useful part.
  const fast = polar ? steepFrom(polar, slow, limit) : limit;
  const sink = (v: number, turn: number) => (polar && v >= slow * 0.6 && v <= fast ? sinkRate(polar, v, turn) : NaN);
  const top = Math.max(2, (trigger ?? 0) * 1.3, polar ? sinkRate(polar, fast, bank) : 0);
  const marks: PlotMark[] = [
    { v: values.get("SOAR_THML_ARSPD"), key: "thermal" },
    { v: values.get("SOAR_CRSE_ARSPD"), key: "cruise" },
  ].flatMap(({ v, key }) => (v !== undefined && v > 0 ? [{ x: v, label: t(key) }] : []));
  return (
    <CurvePlot
      label={t("label", { sink: polar ? sinkRate(polar, values.get("AIRSPEED_CRUISE") || (slow + fast) / 2).toFixed(1) : "—" })}
      domain={{ x: [0, Math.ceil(fast / 5) * 5], y: [0, Math.ceil(top)] }}
      xLabel={t("airspeed")}
      yLabel={t("sink")}
      curves={[
        ...(trigger === undefined ? [] : [{ id: "trigger", f: () => trigger, tone: "warn" as const, name: t("trigger") }]),
        { id: "straight", f: (v) => sink(v, 0), name: t("straight") },
        { id: "turn", f: (v) => sink(v, bank), tone: "ink", dashed: true, name: t("turning") },
      ]}
      marks={marks}
      livePoint={() => {
        const v = live("vfr")?.airspeed;
        return polar && v !== undefined && v > 0 ? [v, sinkRate(polar, v)] : null;
      }}
    />
  );
}
