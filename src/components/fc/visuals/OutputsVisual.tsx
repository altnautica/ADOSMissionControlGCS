"use client";

/**
 * @module fc/visuals/OutputsVisual
 * @description Every output as an upright bar on the pulse axis, with its
 * minimum, trim and maximum marked and the live signal filling it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { clamp01, liveOutputs, show, useLive, write } from "./live";
import type { FcValues, FcVisualProps } from "./types";
import { Label, VisualFrame } from "./VisualFrame";

/** PX4 groups its outputs by the hardware behind them, each group numbered from 1. */
const PX4_BANKS = [
  { bank: "main", prefix: "PWM_MAIN" },
  { bank: "aux", prefix: "PWM_AUX" },
  { bank: "can", prefix: "UAVCAN_EC" },
] as const;

export interface OutputMarks {
  /** Output number as the firmware counts it, from 1. */
  n: number;
  bank?: (typeof PX4_BANKS)[number]["bank"];
  min?: number;
  trim?: number;
  max?: number;
}

const MOST_OUTPUTS = 32;
/** Outputs one SERVO_OUTPUT_RAW message carries. */
const PER_MESSAGE = 16;
const LO = 800;
const HI = 2200;
const TOP = 30;
const TALL = 200;
/** Room for "Output 10" under a bar. */
const WIDEST_SLOT = 66;

const y = (us: number) => TOP + TALL * (1 - clamp01((us - LO) / (HI - LO)));

/** Outputs the vehicle describes: ArduPilot servo rows, or PX4's main, auxiliary and CAN outputs. An output with no function drives nothing and would only be noise. */
export function outputMarks(values: FcValues): OutputMarks[] {
  const numbers = Array.from({ length: MOST_OUTPUTS }, (_, i) => i + 1);
  const servos = numbers.filter((n) => values.get(`SERVO${n}_FUNCTION`)).map((n) => ({
    n, min: values.get(`SERVO${n}_MIN`), trim: values.get(`SERVO${n}_TRIM`), max: values.get(`SERVO${n}_MAX`),
  }));
  if (servos.length > 0) return servos;
  return PX4_BANKS.flatMap(({ bank, prefix }) => numbers.filter((n) => values.get(`${prefix}_FUNC${n}`)).map((n) => ({
    n,
    bank,
    // A CAN speed controller counts throttle steps, which have no place on a pulse axis.
    ...(bank === "can" ? {} : { min: values.get(`${prefix}_MIN${n}`), max: values.get(`${prefix}_MAX${n}`) }),
  })));
}

/** Which message reports an output, and where in it. PX4 does not say which one its CAN outputs are in. */
export function outputSource({ n, bank }: Pick<OutputMarks, "n" | "bank">): { port: number; index: number } | null {
  if (bank === "can") return null;
  if (bank === "aux") return { port: 1, index: n - 1 };
  return { port: Math.floor((n - 1) / PER_MESSAGE), index: (n - 1) % PER_MESSAGE };
}

/** PX4's function number of motor 1; the others count on from it. */
const PX4_MOTOR_1 = 101;

/**
 * Where the vehicle reports a motor's signal: the output the motor is assigned
 * to, or null when it has none, or none that is reported. The motor's own
 * number is its output only on a vehicle that has no output functions.
 */
export function motorSource(values: FcValues, motor: number): { port: number; index: number } | null {
  // SERVOn_FUNCTION: motors 1 to 8 are 33 to 40, motors 9 to 12 are 82 to 85.
  const servoFunction = motor <= 8 ? 32 + motor : 73 + motor;
  let assignable = false;
  for (let n = 1; n <= MOST_OUTPUTS; n++) {
    const fn = values.get(`SERVO${n}_FUNCTION`);
    if (fn === servoFunction) return outputSource({ n });
    assignable ||= fn !== undefined;
  }
  if (assignable) return null;
  for (const { bank, prefix } of PX4_BANKS) {
    for (let n = 1; n <= MOST_OUTPUTS; n++) {
      const fn = values.get(`${prefix}_FUNC${n}`);
      if (fn === PX4_MOTOR_1 + motor - 1) return outputSource({ n, bank });
      assignable ||= fn !== undefined;
    }
  }
  return assignable ? null : outputSource({ n: motor });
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
  const bars = useRef<({ bar: SVGRectElement | null; value: SVGTextElement | null } | undefined)[]>([]);
  const note = useRef<HTMLSpanElement>(null);
  // The bars share the width right of the axis numbers.
  const slot = Math.min(WIDEST_SLOT, 356 / Math.max(outputs.length, 1));
  const width = Math.min(26, slot * 0.55);
  const left = 215 - (slot * (outputs.length - 1)) / 2;
  /** Too narrow for every number, and for pulses even on two lines. */
  const crowded = slot < 16;
  const twoLines = !crowded && slot < 34;
  const below = TOP + TALL + (twoLines ? 46 : 30);
  const banks = [...new Set(outputs.map((o) => o.bank))];
  /** Every group numbers from 1; only the main one alone needs no name. */
  const named = banks.some((bank) => bank !== undefined && bank !== "main");

  useLive(() => {
    let any = false;
    outputs.forEach((o, i) => {
      const el = bars.current[i];
      const source = reported ? outputSource(o) : null;
      const message = source && liveOutputs(source.port);
      any ||= message !== null;
      const us = source && message?.servos[source.index];
      show(el?.bar ?? null, Boolean(us));
      if (us && el?.bar) {
        const top = y(us);
        el.bar.setAttribute("y", String(top));
        el.bar.setAttribute("height", String(Math.max(2, TOP + TALL - top)));
      }
      write(el?.value ?? null, us ? String(us) : "—");
    });
    if (note.current) note.current.hidden = any;
  });
  const bind = (i: number, part: "bar" | "value") => (el: SVGRectElement | SVGTextElement | null) => {
    bars.current[i] = { bar: null, value: null, ...bars.current[i], [part]: el };
  };

  if (outputs.length === 0) {
    return (
      <VisualFrame label={nothing}>
        <Label x={200} y={150}>{nothing}</Label>
      </VisualFrame>
    );
  }
  return (
    <VisualFrame label={t("label", { count: outputs.length })} note={note} height={below + (named ? 40 : 24)}>
      {[1000, 1500, 2000].map((us) => (
        <g key={us}>
          <line x1={36} x2={394} y1={y(us)} y2={y(us)} className="stroke-border-default" strokeDasharray="2 4" />
          <Label x={2} y={y(us)} anchor="start">{us}</Label>
        </g>
      ))}
      {outputs.map((o, i) => {
        const x = left + i * slot;
        return (
          <g key={`${o.bank ?? ""}${o.n}`}>
            <rect x={x - width / 2} y={TOP} width={width} height={TALL} rx={4} className="fill-bg-tertiary" />
            <rect ref={bind(i, "bar")} x={x - width / 2} width={width} rx={3} className="fill-accent-primary/80" style={{ display: "none" }} />
            {([o.min, o.max] as const).map((us, k) =>
              us === undefined ? null : (
                <line key={k} x1={x - width / 2 - 3} x2={x + width / 2 + 3} y1={y(us)} y2={y(us)} className="stroke-text-primary" strokeWidth={2} />
              ),
            )}
            {o.trim !== undefined && <path d={`M${x + width / 2 + 1} ${y(o.trim)}l6 -4v8z`} className="fill-status-warning" />}
            {/* With a few outputs there is room to say what the number is. */}
            {!(crowded && i % 2) && <Label x={x} y={TOP + TALL + 14} tone="ink" bold>{slot >= WIDEST_SLOT ? t("output", { n: o.n }) : o.n}</Label>}
            {!crowded && <Label x={x} y={twoLines && i % 2 === 0 ? below - 16 : below} textRef={bind(i, "value")} />}
          </g>
        );
      })}
      {named && banks.map((bank) => {
        const first = outputs.findIndex((o) => o.bank === bank);
        const count = outputs.filter((o) => o.bank === bank).length;
        return bank && <Label key={bank} x={left + (first + (count - 1) / 2) * slot} y={below + 17}>{t(`bank.${bank}`)}</Label>;
      })}
      <Label x={36} y={12} anchor="start">{t("legend")}</Label>
    </VisualFrame>
  );
}

export function OutputsVisual({ values }: FcVisualProps) {
  return <OutputBarsDrawing outputs={outputMarks(values)} />;
}
