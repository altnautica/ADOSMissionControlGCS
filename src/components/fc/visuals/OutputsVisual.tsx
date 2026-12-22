"use client";

/**
 * @module fc/visuals/OutputsVisual
 * @description Every output as an upright bar on the pulse axis, with its
 * minimum, trim and maximum marked and the live signal filling it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, live, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { Label, VisualFrame } from "./VisualFrame";

export interface OutputMarks {
  /** Output number as the firmware counts it, from 1. */
  n: number;
  min?: number;
  trim?: number;
  max?: number;
}

const MAX_OUTPUTS = 16;
const LO = 800;
const HI = 2200;
const TOP = 30;
const TALL = 200;

const y = (us: number) => TOP + TALL * (1 - clamp01((us - LO) / (HI - LO)));

/** Outputs the vehicle describes: ArduPilot servo rows, or PX4 main outputs. */
export function outputMarks(values: FcValues): OutputMarks[] {
  const rows: OutputMarks[] = [];
  for (let n = 1; n <= MAX_OUTPUTS; n++) {
    const ap = values.get(`SERVO${n}_FUNCTION`);
    const px4 = values.get(`PWM_MAIN_FUNC${n}`);
    // An output with no function drives nothing and would only be noise.
    if (ap) rows.push({ n, min: values.get(`SERVO${n}_MIN`), trim: values.get(`SERVO${n}_TRIM`), max: values.get(`SERVO${n}_MAX`) });
    else if (px4) rows.push({ n, min: values.get(`PWM_MAIN_MIN${n}`), max: values.get(`PWM_MAIN_MAX${n}`) });
  }
  return rows;
}

/** The bars alone, for a page that knows its outputs from elsewhere. */
export function OutputBarsDrawing({ outputs, reported = true, none }: {
  outputs: readonly OutputMarks[];
  /** False when the live output stream is about other outputs: MSP reports motors, not servos. */
  reported?: boolean;
  /** Said when there is nothing to draw, by a page about one kind of output. */
  none?: string;
}) {
  const t = useTranslations("fcVisuals.outputs");
  const nothing = none ?? t("none");
  const bars = useRef(new Map<number, { bar: SVGRectElement | null; value: SVGTextElement | null }>());
  const note = useRef<HTMLSpanElement>(null);
  const slot = Math.min(56, 360 / Math.max(outputs.length, 1));
  const width = Math.min(26, slot * 0.55);
  const left = 200 - (slot * outputs.length) / 2 + slot / 2;

  useLive(() => {
    const out = reported ? live("servoOutput") : null;
    if (note.current) note.current.hidden = out !== null;
    for (const [n, el] of bars.current) {
      const us = out?.servos[n - 1];
      show(el.bar, Boolean(us));
      if (us && el.bar) {
        const top = y(us);
        el.bar.setAttribute("y", String(top));
        el.bar.setAttribute("height", String(Math.max(2, TOP + TALL - top)));
      }
      write(el.value, us ? String(us) : "—");
    }
  });
  const bind = (n: number, part: "bar" | "value") => (el: SVGRectElement | SVGTextElement | null) => {
    const entry = bars.current.get(n) ?? { bar: null, value: null };
    if (part === "bar") entry.bar = el as SVGRectElement | null;
    else entry.value = el as SVGTextElement | null;
    if (entry.bar || entry.value) bars.current.set(n, entry);
    else bars.current.delete(n);
  };

  if (outputs.length === 0) {
    return (
      <VisualFrame label={nothing}>
        <Label x={200} y={150} size={12}>{nothing}</Label>
      </VisualFrame>
    );
  }
  return (
    <VisualFrame label={t("label", { count: outputs.length })} note={note} height={284}>
      {[1000, 1500, 2000].map((us) => (
        <g key={us}>
          <line x1={24} x2={390} y1={y(us)} y2={y(us)} className="stroke-border-default" strokeDasharray="2 4" />
          <Label x={2} y={y(us)} anchor="start" size={9}>{us}</Label>
        </g>
      ))}
      {outputs.map((o, i) => {
        const x = left + i * slot + 8;
        return (
          <g key={o.n}>
            <rect x={x - width / 2} y={TOP} width={width} height={TALL} rx={4} className="fill-bg-tertiary" />
            <rect ref={bind(o.n, "bar")} x={x - width / 2} width={width} rx={3} className="fill-accent-primary/80" style={{ display: "none" }} />
            {([o.min, o.max] as const).map((us, k) =>
              us === undefined ? null : (
                <line key={k} x1={x - width / 2 - 3} x2={x + width / 2 + 3} y1={y(us)} y2={y(us)} className="stroke-text-primary" strokeWidth={2} />
              ),
            )}
            {o.trim !== undefined && <path d={`M${x + width / 2 + 1} ${y(o.trim)}l6 -4v8z`} className="fill-status-warning" />}
            <Label x={x} y={TOP + TALL + 14} tone="ink" size={11} bold>{o.n}</Label>
            {slot >= 26 && <Label x={x} y={TOP + TALL + 29} size={9} textRef={bind(o.n, "value")} />}
          </g>
        );
      })}
      <Label x={24} y={12} anchor="start" size={10}>{t("legend")}</Label>
    </VisualFrame>
  );
}

export function OutputsVisual({ values }: FcVisualProps) {
  return <OutputBarsDrawing outputs={outputMarks(values)} />;
}
