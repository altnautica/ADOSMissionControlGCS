"use client";

/**
 * @module fc/visuals/CameraVisual
 * @description Two photos in a row from the side: the ground each one covers
 * at the height flown now, and how much they share. A vehicle that does not
 * fly has no height to work that out from: its camera shows the angle it sees.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { footprint } from "@/components/fc/gimbal/photo-footprint";
import { silhouetteOf, type Silhouette } from "./airframe-geometry";
import { live, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { VehicleAbove, VehicleFront } from "./vehicle-outlines";
import { Label, VisualFrame, firstOf, shown } from "./VisualFrame";

const GROUND = 226;
const TALL = 170;
/** Room for both footprints. */
const WIDE = 340;
/** Height drawn while the vehicle is on the ground. */
const EXAMPLE_HEIGHT = 50;
const AIRBORNE = 2;

const NOT_FLYING: readonly Silhouette[] = ["rover", "boat", "sub"];

export function CameraVisual({ values }: FcVisualProps) {
  const shape = silhouetteOf(values, useVehicle().vehicleClass);
  return NOT_FLYING.includes(shape) ? <AngleView values={values} shape={shape} /> : <FootprintView values={values} shape={shape} />;
}

interface ViewProps {
  values: FcValues;
  shape: Silhouette;
}

/** Metres between photos, or 0 when distance does not fire them. */
function photoDistance(values: FcValues): number {
  const timed = [1, 2].includes(values.get("TRIG_MODE") ?? 0);
  return timed ? 0 : firstOf(values, "CAM1_TRIGG_DIST", "TRIG_DISTANCE")?.value ?? 0;
}

const CAMERA_Y = 134;
const SIGHT = 106;

/** The vehicle from above with the angle its camera sees ahead. */
function AngleView({ values, shape }: ViewProps) {
  const t = useTranslations("fcVisuals.camera");
  const tGroup = useTranslations("fcGroups");
  const fov = values.get("CAM1_HFOV") || values.get("CAM1_VFOV") || null;
  const distance = photoDistance(values);
  const half = (Math.min(fov ?? 0, 350) / 2) * (Math.PI / 180);
  const x = Math.sin(half) * SIGHT;
  const y = CAMERA_Y - Math.cos(half) * SIGHT;
  return (
    <VisualFrame label={`${tGroup("lens")}: ${shown(fov, "°")}`}>
      <g transform="translate(200 196)" className="fill-bg-tertiary stroke-border-strong"><VehicleAbove shape={shape} /></g>
      {fov !== null && (
        <>
          <path d={`M200 ${CAMERA_Y}L${200 - x} ${y}A${SIGHT} ${SIGHT} 0 ${fov > 180 ? 1 : 0} 1 ${200 + x} ${y}z`} className="fill-accent-primary/15 stroke-accent-primary" strokeWidth={1.5} strokeLinejoin="round" />
          <Label x={200} y={58} tone="ink" size={14} bold>{shown(fov, "°")}</Label>
        </>
      )}
      <circle cx={200} cy={CAMERA_Y} r={5} className="fill-text-primary" />
      {fov === null && <Label x={200} y={60}>{t("noLens")}</Label>}
      <Label x={200} y={286}>{distance === 0 ? t("noDistance") : t("every", { m: shown(distance, "", 1) })}</Label>
    </VisualFrame>
  );
}

function FootprintView({ values, shape }: ViewProps) {
  const t = useTranslations("fcVisuals.camera");
  const first = useRef<SVGPathElement>(null);
  const second = useRef<SVGGElement>(null);
  const cone = useRef<SVGPathElement>(null);
  const shared = useRef<SVGRectElement>(null);
  const craft = useRef<SVGGElement>(null);
  const covers = useRef<SVGTextElement>(null);
  const spacing = useRef<SVGTextElement>(null);
  const from = useRef<SVGTextElement>(null);
  const note = useRef<HTMLSpanElement>(null);

  // 0 is ArduPilot's "not set".
  const fov = values.get("CAM1_VFOV") || values.get("CAM1_HFOV") || null;
  const distance = photoDistance(values);

  useLive(() => {
    const position = live("position");
    const height = position?.relativeAlt ?? 0;
    const flying = height > AIRBORNE;
    if (note.current) note.current.hidden = position !== null;
    const h = flying ? height : EXAMPLE_HEIGHT;
    const covered = fov === null ? h : footprint(h, fov);
    // Both photos fit, and the vehicle never rises out of the drawing.
    const scale = Math.min(TALL / h, WIDE / (covered + Math.min(distance, covered * 1.5)));
    const half = (covered * scale) / 2;
    const step = Math.min(distance, covered * 1.5) * scale;
    const x = 200 - step / 2;
    const y = GROUND - h * scale;
    const path = `M0 ${y}L${-half} ${GROUND}H${half}z`;
    first.current?.setAttribute("d", path);
    first.current?.setAttribute("transform", `translate(${x})`);
    cone.current?.setAttribute("d", path);
    second.current?.setAttribute("transform", `translate(${x + step})`);
    show(second.current, step > 0);
    craft.current?.setAttribute("transform", `translate(${x} ${y})`);
    const overlap = fov === null || distance === 0 ? 0 : Math.max(0, 1 - distance / covered);
    show(shared.current, overlap > 0);
    shared.current?.setAttribute("x", String(x + step - half));
    shared.current?.setAttribute("width", String(Math.max(0, 2 * half - step)));
    write(from.current, t(flying ? "height" : "exampleHeight", { m: h.toFixed(0) }));
    write(covers.current, fov === null ? t("noLens") : t("covers", { m: covered.toFixed(0) }));
    write(spacing.current, distance === 0
      ? t("noDistance")
      : fov === null ? t("every", { m: shown(distance, "", 1) }) : t("overlap", { m: distance.toFixed(1), percent: Math.round(overlap * 100) }));
  });

  return (
    <VisualFrame label={t("label")} note={note}>
      <path d={`M16 ${GROUND}H384`} className="stroke-border-strong" strokeWidth={2} />
      <g ref={second}>
        <path ref={cone} className="fill-none stroke-text-tertiary" strokeDasharray="4 4" />
      </g>
      <path ref={first} className="fill-accent-primary/15 stroke-accent-primary" strokeWidth={1.5} strokeLinejoin="round" />
      <rect ref={shared} y={GROUND - 4} height={8} rx={3} className="fill-status-success" />
      <g ref={craft} className="fill-text-primary stroke-text-primary">
        <g transform="scale(0.5)"><VehicleFront shape={shape} /></g>
      </g>
      <Label x={392} y={14} anchor="end" textRef={from} />
      <Label x={200} y={250} size={13} tone="ink" textRef={covers} />
      <Label x={200} y={272} textRef={spacing} />
    </VisualFrame>
  );
}
