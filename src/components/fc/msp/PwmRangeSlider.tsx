"use client";

/**
 * @module fc/msp/PwmRangeSlider
 * @description A pulse range with a thumb at each end, on the 25 µs steps Betaflight and
 * iNav store it in, and the switch's live position over it.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";


/** Ranges are stored as steps of 25 µs from 900 µs, 48 of them up to 2100 µs. */
export const PWM_RANGE_STEPS = 48;
export const stepToPwm = (step: number) => 900 + step * 25;
export const pwmToStep = (pwm: number) => Math.min(PWM_RANGE_STEPS, Math.max(0, Math.round((pwm - 900) / 25)));

const AUX_CHANNELS = 14;
export const AUX_OPTIONS = Array.from({ length: AUX_CHANNELS }, (_, i) => ({ value: String(i), label: `AUX ${i + 1}` }));

/**
 * Which thumb a press at `step` grabs: the start thumb at or left of the
 * range, the end thumb at or right of it, otherwise the closer one.
 */
export function nearestThumb(step: number, start: number, end: number): "start" | "end" {
  if (step <= start) return "start";
  if (step >= end) return "end";
  return step - start < end - step ? "start" : "end";
}

const percent = (step: number) => `${(step / PWM_RANGE_STEPS) * 100}%`;

export function PwmRangeSlider({ name, start, end, onChange, activePwm, disabled = false }: {
  /** What the range turns on, for its accessible name. */
  name: string;
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
  /** Live channel pulse; undefined without current RC. */
  activePwm: number | undefined;
  disabled?: boolean;
}) {
  const t = useTranslations("fcTables");
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef<"start" | "end" | null>(null);
  const live = activePwm || undefined;
  const active = live !== undefined && live >= stepToPwm(start) && live < stepToPwm(end);

  const stepAt = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return start;
    return Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * PWM_RANGE_STEPS);
  };
  const move = (thumb: "start" | "end", step: number) => {
    if (disabled) return;
    const [from, to] = thumb === "start" ? [Math.max(0, Math.min(step, end - 1)), end] : [start, Math.min(PWM_RANGE_STEPS, Math.max(step, start + 1))];
    if (from !== start || to !== end) onChange(from, to);
  };
  return (
    <div className={cn("min-w-0 flex-1", disabled && "opacity-50")}>
      <div className="flex justify-between font-mono text-2xs tabular-nums text-text-secondary">
        <span>{stepToPwm(start)}</span>
        <span>{stepToPwm(end)} µs</span>
      </div>
      <div
        ref={track}
        data-testid="pwm-range-track"
        className={cn("relative mx-2 h-6 touch-none select-none", !disabled && "cursor-pointer")}
        onPointerDown={(e) => {
          if (disabled) return;
          const step = stepAt(e.clientX);
          dragging.current = nearestThumb(step, start, end);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          move(dragging.current, step);
        }}
        onPointerMove={(e) => {
          if (dragging.current) move(dragging.current, stepAt(e.clientX));
        }}
        onPointerUp={() => { dragging.current = null; }}
        onPointerCancel={() => { dragging.current = null; }}
      >
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-bg-tertiary" />
        <span
          className={cn("absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full", active ? "bg-status-success" : "bg-accent-primary/60")}
          style={{ left: percent(start), right: `calc(100% - ${percent(end)})` }}
        />
        {live !== undefined && <span className="absolute inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-text-primary" style={{ left: percent(pwmToStep(live)) }} />}
        {(["start", "end"] as const).map((thumb) => (
          <input
            key={thumb}
            type="range"
            aria-label={t(thumb === "start" ? "rangeStart" : "rangeEnd", { name })}
            aria-valuetext={`${stepToPwm(thumb === "start" ? start : end)} µs`}
            min={0}
            max={PWM_RANGE_STEPS}
            value={thumb === "start" ? start : end}
            disabled={disabled}
            onChange={(e) => move(thumb, Number(e.target.value))}
            // Keyboard only: the track decides which thumb a press takes.
            className="peer pointer-events-none absolute inset-0 w-full opacity-0"
          />
        ))}
        {[start, end].map((step, i) => (
          <span key={i} aria-hidden className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent-primary bg-bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-accent-primary" style={{ left: percent(step) }} />
        ))}
      </div>
    </div>
  );
}
