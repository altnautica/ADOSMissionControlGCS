"use client";

/**
 * @module fc/visuals/RadarVisual
 * @description What is around the vehicle, nose up: traffic by bearing and
 * distance, or the nearest obstacle in each direction.
 * @license GPL-3.0-only
 */

import { useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { isFresh } from "@/lib/telemetry/freshness";
import { live, show, useLive, write } from "./live";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame, firstOf } from "./VisualFrame";

const R = 118;
const M_PER_DEG = 111_320;
const MAX_CONTACTS = 24;
/** Obstacle distances beyond this many centimetres mean "nothing there". */
const NO_OBSTACLE = 65_535;

const polar = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
};

/** The rings, what is drawn on them in `children`, and the distance of each ring readable above both. */
function Rings({ reach, unit, children }: { reach: number; unit: string; children?: ReactNode }) {
  const rings = [1 / 3, 2 / 3, 1];
  return (
    <>
      {rings.map((k) => (
        <circle key={k} r={R * k} className="fill-none stroke-border-strong" strokeDasharray={k === 1 ? undefined : "3 5"} />
      ))}
      <path d={`M0 ${-R}V${R}M${-R} 0H${R}`} className="stroke-border-default" />
      {children}
      {rings.map((k) => (
        <Label key={k} x={0} y={-R * k} outlined>{`${Number((reach * k).toFixed(reach < 10 ? 1 : 0))} ${unit}`}</Label>
      ))}
      <path d="M0 -11l8 20l-8 -5l-8 5z" className="fill-accent-primary" />
    </>
  );
}

interface Place {
  lat: number;
  lon: number;
}

/** Everyone within reach, nearest first, with the way there. */
export function trafficAround<T extends Place>(me: Place, vehicles: readonly T[], reachKm: number): { vehicle: T; bearing: number; km: number }[] {
  const cos = Math.cos((me.lat * Math.PI) / 180);
  return vehicles
    .map((vehicle) => {
      const north = ((vehicle.lat - me.lat) * M_PER_DEG) / 1000;
      const east = ((vehicle.lon - me.lon) * M_PER_DEG * cos) / 1000;
      return { vehicle, bearing: (Math.atan2(east, north) * 180) / Math.PI, km: Math.hypot(north, east) };
    })
    .filter(({ km }) => km <= reachKm)
    .sort((a, b) => a.km - b.km);
}

/** Traffic around the vehicle. */
export function TrafficRadarVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.radar");
  const dots = useRef<(SVGGElement | null)[]>([]);
  const count = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const reachKm = (firstOf(values, "ADSB_LIST_RADIUS")?.value || 10_000) / 1000;

  useLive(() => {
    const me = live("position");
    const { adsbVehicles, adsbUpdatedAt } = useTelemetryStore.getState();
    const heard = me !== null && isFresh(adsbUpdatedAt || undefined, Date.now());
    if (note.current) note.current.hidden = heard;
    const near = heard ? trafficAround(me, adsbVehicles, reachKm) : [];
    const heading = me?.heading ?? 0;
    dots.current.forEach((dot, i) => {
      const contact = near.at(i);
      show(dot, contact !== undefined);
      if (contact) {
        dot?.setAttribute("transform", `translate(${polar(contact.bearing - heading, (contact.km / reachKm) * R)}) rotate(${contact.vehicle.heading - heading})`);
      }
    });
    write(count.current, heard ? t("contacts", { count: near.length }) : "");
  });

  return (
    <VisualFrame label={t("traffic")} note={note}>
      <g transform="translate(200 138)">
        <Rings reach={reachKm} unit="km" />
        {Array.from({ length: MAX_CONTACTS }, (_, i) => (
          <g key={i} ref={(el) => { dots.current[i] = el; }} style={{ display: "none" }}>
            <path d="M0 -8l6 14l-6 -4l-6 4z" className="fill-status-warning" />
          </g>
        ))}
      </g>
      <Label x={200} y={276} tone="ink" size={13} textRef={count} />
    </VisualFrame>
  );
}

/** Obstacles around the vehicle, one wedge per measured direction. */
export function ObstacleRadarVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.radar");
  const area = useRef<SVGPathElement>(null);
  const nearest = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const reach = firstOf(values, "PRX1_MAX", "OA_BR_LOOKAHEAD", "AVOID_DIST_MAX")?.value || 10;
  const margin = firstOf(values, "AVOID_MARGIN", "OA_MARGIN_MAX", "CP_DIST")?.value ?? null;

  useLive(() => {
    const o = live("obstacle");
    if (note.current) note.current.hidden = o !== null;
    let path = "";
    let closest = Infinity;
    if (o) {
      const step = o.incrementF || o.increment;
      o.distances.forEach((cm, i) => {
        if (cm >= NO_OBSTACLE || cm > o.maxDistance || cm < o.minDistance) return;
        const m = cm / 100;
        closest = Math.min(closest, m);
        const r = Math.min(1, m / reach) * R;
        const from = o.angleOffset + (i - 0.5) * step;
        path += `M${polar(from, r)}L${polar(from + step, r)}`;
      });
    }
    area.current?.setAttribute("d", path);
    write(nearest.current, o === null ? "—" : Number.isFinite(closest) ? t("nearest", { m: closest.toFixed(1) }) : t("clear"));
  });

  return (
    <VisualFrame label={t("obstacles")} note={note}>
      <g transform="translate(200 138)">
        <Rings reach={reach} unit="m">
          {margin !== null && <circle r={Math.min(1, margin / reach) * R} className="fill-status-warning/15 stroke-status-warning" strokeDasharray="4 3" />}
        </Rings>
        <path ref={area} className="fill-none stroke-status-error" strokeWidth={6} strokeLinecap="round" />
      </g>
      <Label x={200} y={276} tone="ink" size={13} textRef={nearest} />
    </VisualFrame>
  );
}

/** Wind on a sailing boat: the true wind, and the angle it cannot sail into. */
export function WindRadarVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.radar");
  const arrow = useRef<SVGGElement>(null);
  const speed = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const noGo = values.get("SAIL_NO_GO_ANGLE") ?? null;
  useLive(() => {
    const w = live("wind");
    const heading = live("attitude")?.yaw ?? null;
    const known = w !== null && heading !== null;
    if (note.current) note.current.hidden = known;
    if (arrow.current) arrow.current.style.display = known ? "" : "none";
    if (known) arrow.current?.setAttribute("transform", `rotate(${w.direction - heading})`);
    write(speed.current, w ? t("wind", { speed: w.speed.toFixed(1) }) : "—");
  });
  return (
    <VisualFrame label={t("sailing")} note={note}>
      <g transform="translate(200 138)">
        <circle r={R} className="fill-none stroke-border-strong" />
        <path d="M0 -54q20 24 20 54v36q0 8 -8 8h-24q-8 0 -8 -8v-36q0 -30 20 -54z" className="fill-bg-tertiary stroke-border-strong" />
        <g ref={arrow} style={{ display: "none" }}>
          {noGo !== null && <path d={`M0 0L${polar(-noGo, R)}A${R} ${R} 0 0 1 ${polar(noGo, R)}z`} className="fill-status-error/20" />}
          <path d={`M0 ${-R}V${-R + 44}M-8 ${-R + 32}l8 12l8 -12`} className="fill-none stroke-accent-primary" strokeWidth={4} strokeLinecap="round" />
        </g>
      </g>
      <Label x={200} y={276} tone="ink" size={13} textRef={speed} />
    </VisualFrame>
  );
}
