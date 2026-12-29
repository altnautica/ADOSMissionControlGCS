"use client";

/**
 * @module fc/visuals/FenceVisual
 * @description The fence from the side and from above: floor, ceiling and
 * radius around home, with the vehicle where it is now. A limit that is
 * switched off is drawn faint. A submarine has the water surface at the top and
 * its depth limit below.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { silhouetteOf } from "./airframe-geometry";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { VehicleAbove, VehicleFront } from "./vehicle-outlines";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

export interface FenceLimits {
  ceiling: number | null;
  floor: number | null;
  radius: number | null;
  polygon: boolean;
}

/** The limits in force. ArduPilot picks them by a bitmask; PX4 by a non-zero distance. */
export function fenceLimits(values: FcValues): FenceLimits {
  const type = values.get("FENCE_TYPE");
  if (type !== undefined) {
    const bit = (n: number, v: number | undefined) => (type & (1 << n) && v !== undefined ? v : null);
    return {
      ceiling: bit(0, values.get("FENCE_ALT_MAX")),
      radius: bit(1, values.get("FENCE_RADIUS")),
      polygon: Boolean(type & 4),
      floor: bit(3, values.get("FENCE_ALT_MIN")),
    };
  }
  return {
    ceiling: values.get("GF_MAX_VER_DIST") || null,
    radius: values.get("GF_MAX_HOR_DIST") || null,
    floor: null,
    polygon: false,
  };
}

const GROUND = 236;
/** The water surface in a submarine's drawing. */
const SURFACE = 46;
const M_PER_DEG = 111_320;

export function FenceVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.fence");
  const shape = silhouetteOf(values, useVehicle().vehicleClass);
  const tGroup = useTranslations("fcGroups");
  const limits = fenceLimits(values);
  const { floor, radius, polygon } = limits;
  const sub = shape === "sub";
  // A ceiling above the water limits nothing down here.
  const ceiling = sub && limits.ceiling !== null && limits.ceiling >= 0 ? null : limits.ceiling;
  const off = firstOf(values, "FENCE_ENABLE")?.value === 0 || values.get("GF_ACTION") === 0;
  const side = useRef<SVGGElement>(null);
  const plan = useRef<SVGGElement>(null);
  const height = useRef<SVGTextElement>(null);
  const distance = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const far = Math.max(...[ceiling ?? 0, floor ?? 0].map((m) => (sub ? -m : m)), 10) * 1.2;
  const reach = (radius ?? 100) * 1.25;
  const yOf = (m: number) => (sub ? SURFACE + clamp01(-m / far) * 190 : GROUND - clamp01(m / far) * 190);
  const top = ceiling === null ? (sub ? SURFACE : 30) : yOf(ceiling);

  useLive(() => {
    const p = live("position");
    const home = live("homePosition");
    const alt = p?.relativeAlt ?? null;
    if (note.current) note.current.hidden = p !== null;
    show(side.current, alt !== null);
    if (alt !== null) side.current?.setAttribute("transform", `translate(96 ${yOf(alt)})`);
    write(height.current, shown(alt, "m", 1));
    show(plan.current, p !== null && home !== null);
    if (p && home) {
      const north = (p.lat - home.lat) * M_PER_DEG;
      const east = (p.lon - home.lon) * M_PER_DEG * Math.cos((home.lat * Math.PI) / 180);
      const away = Math.hypot(north, east);
      const k = (away > reach ? reach / away : 1) * (84 / reach);
      plan.current?.setAttribute("transform", `translate(${292 + east * k} ${136 - north * k}) rotate(${p.heading ?? 0}) scale(0.16)`);
      write(distance.current, shown(away, "m"));
    } else write(distance.current, "—");
  });

  const wall = 84 / 1.25;
  return (
    <VisualFrame
      label={t("label", { ceiling: shown(ceiling, "m"), floor: shown(floor, "m"), radius: shown(radius, "m") })}
      note={note}
    >
      <g className={off ? "opacity-45" : undefined}>
        <rect x={14} y={top} width={164} height={(floor === null ? GROUND : yOf(floor)) - top} className="fill-accent-primary/10" />
        {ceiling !== null && (
          <g>
            <line x1={14} x2={178} y1={yOf(ceiling)} y2={yOf(ceiling)} className="stroke-accent-primary" strokeWidth={2} />
            <Label x={14} y={yOf(ceiling) - 10} anchor="start" tone="ink">{t("ceiling", { m: shown(ceiling, "m") })}</Label>
          </g>
        )}
        {floor !== null && (
          <g>
            <line x1={14} x2={178} y1={yOf(floor)} y2={yOf(floor)} className="stroke-status-warning" strokeWidth={2} />
            <Label x={14} y={yOf(floor) + 11} anchor="start" tone="ink">{t("floor", { m: shown(floor, "m") })}</Label>
          </g>
        )}
        <circle cx={292} cy={136} r={wall} className={radius === null ? "fill-none stroke-border-strong" : "fill-accent-primary/10 stroke-accent-primary"} strokeWidth={2} strokeDasharray={radius === null ? "4 5" : undefined} />
        <Label x={292} y={136 - wall - 12} tone="ink">{radius === null ? t("noRadius") : t("radius", { m: shown(radius, "m") })}</Label>
      </g>
      <line x1={8} x2={184} y1={sub ? SURFACE : GROUND} y2={sub ? SURFACE : GROUND} className="stroke-text-tertiary" strokeWidth={2} />
      {sub && <Label x={14} y={SURFACE - 11} anchor="start">{tGroup("water")}</Label>}
      <path d="M286 138l6 -7l6 7v6h-12z" className="fill-text-tertiary" />
      <g ref={side} className="fill-text-primary stroke-text-primary" style={{ display: "none" }}>
        <g transform="scale(0.3)"><VehicleFront shape={shape} /></g>
      </g>
      <g ref={plan} className="fill-text-primary stroke-text-primary" style={{ display: "none" }}><VehicleAbove shape={shape} /></g>
      <Label x={96} y={GROUND + 18}>{t("height")}</Label>
      <Label x={96} y={GROUND + 36} tone="ink" size={14} bold textRef={height} />
      <Label x={292} y={GROUND + 18}>{t("fromHome")}</Label>
      <Label x={292} y={GROUND + 36} tone="ink" size={14} bold textRef={distance} />
      {(off || polygon) && <Label x={200} y={12} tone={off ? "warn" : "muted"}>{off ? t("off") : t("polygon")}</Label>}
    </VisualFrame>
  );
}
