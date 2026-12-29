"use client";

/**
 * @module fc/visuals/RangeVisual
 * @description The distance sensor's beam: the span it can measure, the dead
 * zone in front of it, and what it reads now.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { silhouetteOf } from "./airframe-geometry";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { VehicleFront } from "./vehicle-outlines";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const TOP = 54;
const TALL = 200;
/** MAV_SENSOR_ROTATION_PITCH_270: pointing at the ground. */
const DOWN = 25;

export function RangeVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.range");
  const shape = silhouetteOf(values, useVehicle().vehicleClass);
  // The span the sensor itself reports, for a vehicle with no settings for it.
  const [reported, setReported] = useState<{ min: number; max: number } | null>(null);
  const min = values.get("RNGFND1_MIN") ?? reported?.min ?? null;
  const max = values.get("RNGFND1_MAX") ?? reported?.max ?? null;
  const span = Math.max(max ?? 0, 1);
  const beam = useRef<SVGGElement>(null);
  const reading = useRef<SVGTextElement>(null);
  const inside = useRef<SVGGElement>(null);
  const outside = useRef<SVGGElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const d = live("distanceSensor");
    if (note.current) note.current.hidden = d !== null;
    // DISTANCE_SENSOR is in centimetres.
    const m = d ? d.currentDistance / 100 : null;
    const out = m !== null && ((min !== null && m < min) || (max !== null && m > max));
    show(beam.current, m !== null && !out);
    show(inside.current, !out);
    show(outside.current, out);
    if (m !== null) beam.current?.setAttribute("transform", `translate(0 ${TOP + clamp01(m / span) * TALL})`);
    write(reading.current, shown(m, "m", 2));
    if (d && (d.minDistance / 100 !== reported?.min || d.maxDistance / 100 !== reported.max)) {
      setReported({ min: d.minDistance / 100, max: d.maxDistance / 100 });
    }
  });

  const yMin = TOP + clamp01((min ?? 0) / span) * TALL;
  const wide = (y: number) => ((y - TOP) / TALL) * 70 + 6;
  const forward = firstOf(values, "RNGFND1_ORIENT")?.value;
  return (
    <VisualFrame label={t("label", { min: shown(min, "m", 2), max: shown(max, "m", 1) })} note={note}>
      <path d={`M150 ${TOP}L${150 - wide(TOP + TALL)} ${TOP + TALL}H${150 + wide(TOP + TALL)}z`} className="fill-accent-primary/15" />
      <path d={`M150 ${TOP}L${150 - wide(yMin)} ${yMin}H${150 + wide(yMin)}z`} className="fill-status-warning/50" />
      <g transform={`translate(150 ${TOP + 2})`} className="fill-bg-tertiary stroke-border-strong"><VehicleFront shape={shape} /></g>
      <line x1={60} x2={240} y1={TOP + TALL} y2={TOP + TALL} className="stroke-border-strong" strokeWidth={2} />
      <Label x={250} y={yMin} anchor="start" tone="warn">{t("from", { m: shown(min, "m", 2) })}</Label>
      <Label x={250} y={TOP + TALL} anchor="start" tone="ink">{t("to", { m: shown(max, "m", 1) })}</Label>
      <g ref={beam} style={{ display: "none" }}>
        <path d="M90 0h120" className="stroke-text-primary" strokeWidth={3} strokeLinecap="round" />
      </g>
      <Label x={330} y={118} tone="ink" size={24} bold textRef={reading} />
      <g ref={inside}><Label x={330} y={142}>{t("now")}</Label></g>
      <g ref={outside} style={{ display: "none" }}><Label x={330} y={142} tone="warn">{t("outOfRange")}</Label></g>
      {forward !== undefined && forward !== DOWN && <Label x={330} y={40} tone="muted">{t("notDown")}</Label>}
    </VisualFrame>
  );
}
