"use client";

/**
 * @module fc/visuals/AirframeVisual
 * @description The vehicle from above, nose up: its body, each motor with its
 * number and spin direction, and a ring that fills with the live output.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { rotorsOf, silhouetteOf, thrustersOf, type Silhouette } from "./airframe-geometry";
import { liveOutputs, pulse01, show, useLive } from "./live";
import type { FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { Label, VisualFrame } from "./VisualFrame";

const CX = 200;
const CY = 158;
const REACH = 100;
const R = 27;
const RING = 2 * Math.PI * (R + 4);

const BODY = "fill-bg-tertiary stroke-border-strong";

/** Outlines around the vehicle's centre, nose up. */
const SHAPES: Record<Silhouette, string> = {
  multirotor: "M-20 -26q20 -14 40 0l5 26l-5 28q-20 10 -40 0l-5 -28z",
  plane: "M0 -112q10 12 10 44L150 -30v22L10 6L7 78L48 96v14L0 104L-48 110v-14L-7 78L-10 6L-150 -8v-22L-10 -68q0 -32 10 -44z",
  vtol: "M0 -112q10 12 10 44L150 -30v22L10 6L7 78L48 96v14L0 104L-48 110v-14L-7 78L-10 6L-150 -8v-22L-10 -68q0 -32 10 -44z",
  tailsitter: "M0 -58q12 10 14 34L150 2v26L14 34q-14 6 -28 0L-150 28v-26L-14 -24q2 -24 14 -34z",
  heli: "M0 -74q26 10 26 48q0 30 -20 38L4 104h18v8h-44v-8h18L-6 12q-20 -8 -20 -38q0 -38 26 -48z",
  rover: "M-38 -82h76q10 0 10 12v140q0 12 -10 12h-76q-10 0 -10 -12v-140q0 -12 10 -12z",
  boat: "M0 -108q44 48 44 108v78q0 10 -10 10h-68q-10 0 -10 -10v-78q0 -60 44 -108z",
  sub: "M-44 -78q44 -22 88 0q8 78 0 156q-44 22 -88 0q-8 -78 0 -156z",
};

/** Control surfaces and wheels: labelled, not driven. */
const PARTS: Partial<Record<Silhouette, { d: string; x: number; y: number; key: string }[]>> = {
  plane: [
    { d: "M92 -20l52 -1v13l-52 5z", x: 118, y: 14, key: "aileron" },
    { d: "M-92 -20l-52 -1v13l52 5z", x: -118, y: 14, key: "aileron" },
    { d: "M-46 100l92 0v9l-46 -5l-46 5z", x: 74, y: 104, key: "elevator" },
  ],
  vtol: [
    { d: "M112 -20l34 -1v13l-34 4z", x: 128, y: 14, key: "aileron" },
    { d: "M-112 -20l-34 -1v13l34 4z", x: -128, y: 14, key: "aileron" },
  ],
  tailsitter: [
    { d: "M40 20l100 2v7l-100 3z", x: 90, y: 46, key: "elevon" },
    { d: "M-40 20l-100 2v7l100 3z", x: -90, y: 46, key: "elevon" },
  ],
  rover: [
    { d: "M50 -66h14v40h-14z", x: 92, y: -46, key: "steering" },
    { d: "M-50 -66h-14v40h14z", x: -92, y: -46, key: "steering" },
    { d: "M50 28h14v40h-14z", x: 90, y: 48, key: "drive" },
    { d: "M-50 28h-14v40h14z", x: -90, y: 48, key: "drive" },
  ],
  boat: [{ d: "M-4 90h8v20h-8z", x: 34, y: 104, key: "rudder" }],
  heli: [{ d: "M8 98h6v24h-6z", x: 52, y: 110, key: "tailRotor" }],
};

export function AirframeVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.airframe");
  const { vehicleClass } = useVehicle();
  // A rover or a sub names its frame with the same parameters, for other shapes.
  const rotors = vehicleClass === "rover" ? [] : vehicleClass === "sub" ? thrustersOf(values) : rotorsOf(values);
  const shape = silhouetteOf(values, vehicleClass);
  const rings = useRef(new Map<number, SVGCircleElement>());
  const note = useRef<HTMLSpanElement>(null);

  useLive(() => {
    const out = liveOutputs(0);
    if (note.current) note.current.hidden = out !== null || rotors.length === 0;
    for (const [number, ring] of rings.current) {
      const us = out?.servos[number - 1];
      show(ring, us !== undefined && us > 0);
      if (us) ring.style.strokeDashoffset = String(RING * (1 - pulse01(us)));
    }
  });

  const winged = shape === "vtol" || shape === "tailsitter";
  const motors = rotors.filter((r) => !r.isServo).length;
  return (
    <VisualFrame label={t("label", { shape: t(`shape.${shape}`), count: motors })} height={316} note={rotors.length > 0 ? note : undefined}>
      <defs>
        <marker id="fc-spin" viewBox="0 0 8 8" refX={4} refY={4} markerWidth={5} markerHeight={5} orient="auto">
          <path d="M0 0l8 4l-8 4z" className="fill-accent-primary" />
        </marker>
      </defs>
      <path d={`M${CX} 6l7 13h-14z`} className="fill-text-tertiary" />
      <g transform={`translate(${CX} ${CY})`}>
        {shape !== "sub" && rotors.map((r) => (
          <line key={r.number} x2={r.x * REACH} y2={-r.y * REACH} className="stroke-border-strong" strokeWidth={6} strokeLinecap="round" />
        ))}
        <path d={SHAPES[shape]} className={BODY} strokeWidth={1.5} strokeLinejoin="round" transform={winged ? "scale(1.12)" : undefined} />
        {(PARTS[shape] ?? []).map((part) => (
          <g key={`${part.key}${part.x}`}>
            <path d={part.d} className="fill-accent-primary/30 stroke-accent-primary" strokeWidth={1} transform={winged ? "scale(1.12)" : undefined} />
            <Label x={part.x} y={part.y} size={10}>{t(`part.${part.key}`)}</Label>
          </g>
        ))}
        {shape === "heli" && <circle r={96} cy={-26} className="fill-none stroke-accent-primary/50" strokeDasharray="6 6" strokeWidth={2} />}
        {rotors.map((r) => {
          const x = r.x * REACH;
          const y = -r.y * REACH;
          if (r.isServo) return <Label key={r.number} x={x} y={y - 14}>{t("yawServo", { n: r.number })}</Label>;
          return (
            <g key={r.number} transform={`translate(${x} ${y})${r.thruster ? " scale(0.62)" : ""}`}>
              <circle r={R} className="fill-bg-secondary stroke-border-strong" strokeWidth={1.5} />
              <circle
                ref={(el) => {
                  if (el) rings.current.set(r.number, el);
                  else rings.current.delete(r.number);
                }}
                r={R + 4}
                transform="rotate(-90)"
                className="fill-none stroke-accent-primary"
                strokeWidth={4}
                strokeDasharray={RING}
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
              <Label x={0} y={3} tone="ink" size={15} bold>{r.number}</Label>
              {r.spin && <Label x={0} y={17} size={8}>{r.spin}</Label>}
              {(r.thruster === "vertical" || r.thruster === "sideways") && (
                <Label x={x === 0 ? 0 : x > 0 ? 40 : -40} y={x === 0 ? 44 : 3} anchor={x === 0 ? "middle" : x > 0 ? "start" : "end"} size={16}>
                  {t(`thruster.${r.thruster}`)}
                </Label>
              )}
            </g>
          );
        })}
      </g>
    </VisualFrame>
  );
}
