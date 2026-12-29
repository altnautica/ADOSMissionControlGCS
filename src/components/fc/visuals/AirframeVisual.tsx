"use client";

/**
 * @module fc/visuals/AirframeVisual
 * @description The vehicle from above, nose up: its body, each motor with its
 * number and spin direction, and a ring that fills with the live output.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { NOSE_MOTOR, motorsUnplaced, rotorsOf, silhouetteOf, thrustersOf } from "./airframe-geometry";
import { liveOutputs, pulse01, show, useLive } from "./live";
import { motorSource } from "./OutputsVisual";
import type { FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { PARTS, SHAPES } from "./vehicle-outlines";
import { Label, VisualFrame } from "./VisualFrame";

const CX = 200;
const CY = 158;
const REACH = 100;
const R = 27;

const BODY = "fill-bg-tertiary stroke-border-strong";

export function AirframeVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.airframe");
  const { firmware, vehicleClass } = useVehicle();
  const inav = firmware === "inav";
  // iNav names no frame; its output report has a pulse for each motor and 0 after the last.
  const [reported, setReported] = useState(0);
  // A rover or a sub names its frame with the same parameters, for other shapes.
  const placed = vehicleClass === "rover" ? [] : vehicleClass === "sub" ? thrustersOf(values) : rotorsOf(values);
  const rotors = inav && vehicleClass === "plane" && reported === 1 ? [NOSE_MOTOR] : placed;
  const unplaced = rotors.length === 0 && motorsUnplaced(values, vehicleClass, reported);
  const shape = silhouetteOf(values, vehicleClass);
  const rings = useRef(new Map<number, SVGElement>());
  const note = useRef<HTMLSpanElement>(null);
  const sources = rotors.map((r) => motorSource(values, r.number));

  useLive(() => {
    if (inav) {
      const motors = liveOutputs(0)?.servos.filter((us) => us > 0).length;
      if (motors !== undefined && motors !== reported) setReported(motors);
    }
    let any = false;
    for (const [i, r] of rotors.entries()) {
      const source = sources[i];
      const message = source && liveOutputs(source.port);
      any ||= message !== null;
      const us = source && message?.servos[source.index];
      const ring = rings.current.get(r.number);
      show(ring ?? null, Boolean(us));
      if (us && ring) ring.style.strokeDashoffset = String(1 - pulse01(us));
    }
    if (note.current) note.current.hidden = any;
  });

  const bind = (number: number) => (el: SVGElement | null) => {
    if (el) rings.current.set(number, el);
    else rings.current.delete(number);
  };
  const winged = shape === "vtol" || shape === "tailsitter";
  const motors = rotors.filter((r) => !r.isServo).length;
  return (
    <div className="relative grid h-full min-h-0">
      <VisualFrame label={t("label", { shape: t(`shape.${shape}`), count: motors })} height={316} note={rotors.length > 0 ? note : undefined}>
        <defs>
          <marker id="fc-spin" viewBox="0 0 8 8" refX={4} refY={4} markerWidth={5} markerHeight={5} orient="auto">
            <path d="M0 0l8 4l-8 4z" className="fill-accent-primary" />
          </marker>
        </defs>
        <path d={`M${CX} 6l7 13h-14z`} className="fill-text-tertiary" />
        <g transform={`translate(${CX} ${CY})`}>
          {shape !== "sub" && rotors.filter((r) => !r.pusher).map((r) => (
            <line key={r.number} x2={r.x * REACH} y2={-r.y * REACH} className="stroke-border-strong" strokeWidth={6} strokeLinecap="round" />
          ))}
          <path d={SHAPES[shape]} className={BODY} strokeWidth={1.5} strokeLinejoin="round" transform={winged ? "scale(1.12)" : undefined} />
          {(PARTS[shape] ?? []).map((part) => (
            <g key={`${part.key}${part.x}`}>
              <path d={part.d} className="fill-accent-primary/30 stroke-accent-primary" strokeWidth={1} transform={winged ? "scale(1.12)" : undefined} />
              <Label x={part.x} y={part.y} anchor={part.anchor}>{t(`part.${part.key}`)}</Label>
            </g>
          ))}
          {shape === "heli" && <circle r={96} cy={-26} className="fill-none stroke-accent-primary/50" strokeDasharray="6 6" strokeWidth={2} />}
          {rotors.map((r) => {
            const x = r.x * REACH;
            const y = -r.y * REACH;
            if (r.isServo) return <Label key={r.number} x={x} y={y - 14}>{t("yawServo", { n: r.number })}</Label>;
            if (r.pusher) {
              return (
                <g key={r.number} transform={`translate(${x} ${y})`}>
                  <path d={`M${-R} 0H${R}`} className="stroke-text-tertiary" strokeWidth={6} strokeLinecap="round" />
                  <path ref={bind(r.number)} d={`M${-R} 0H${R}`} pathLength={1} strokeDasharray={1} className="stroke-accent-primary" strokeWidth={4} style={{ display: "none" }} />
                  {/* Clear of the lift motors beside it, and of the tail or nose it sits on. */}
                  <Label x={0} y={r.y > 0 ? -14 : 30} tone="ink" size={15} bold>{r.number}</Label>
                </g>
              );
            }
            return (
              <g key={r.number} transform={`translate(${x} ${y})${r.thruster ? " scale(0.62)" : ""}`}>
                <circle r={R} className="fill-bg-secondary stroke-border-strong" strokeWidth={1.5} />
                <circle
                  ref={bind(r.number)}
                  r={R + 4}
                  transform="rotate(-90)"
                  className="fill-none stroke-accent-primary"
                  strokeWidth={4}
                  pathLength={1}
                  strokeDasharray={1}
                  style={{ display: "none" }}
                />
                {r.spin && (
                  <path
                    d={r.spin === "CW" ? "M-13 -12a18 18 0 0 1 26 0" : "M13 -12a18 18 0 0 0 -26 0"}
                    className="fill-none stroke-accent-primary"
                    strokeWidth={1.8}
                    markerEnd="url(#fc-spin)"
                  />
                )}
                <Label x={0} y={r.spin ? 0 : 3} tone="ink" size={r.thruster ? 20 : 15} bold>{r.number}</Label>
                {r.spin && <Label x={0} y={15}>{r.spin}</Label>}
                {(r.thruster === "vertical" || r.thruster === "sideways") && (
                  <Label x={x === 0 ? 0 : x > 0 ? 40 : -40} y={x === 0 ? 44 : 3} anchor={x === 0 ? "middle" : x > 0 ? "start" : "end"} size={20}>
                    {t(`thruster.${r.thruster}`)}
                  </Label>
                )}
              </g>
            );
          })}
        </g>
      </VisualFrame>
      {unplaced && (
        <p role="status" className="absolute inset-x-0 bottom-0 rounded-md bg-bg-tertiary/80 px-2 py-1.5 text-center text-xs text-text-secondary">
          {t("noLayout")}
        </p>
      )}
    </div>
  );
}
