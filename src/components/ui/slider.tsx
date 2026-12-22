"use client";

/**
 * @module ui/slider
 * @description Range input with a filled track, a round thumb and an optional
 * mark at the default value. It stays a native `<input type="range">`, so
 * arrows, Page Up/Down, Home and End step it and assistive technology reads it.
 * @license GPL-3.0-only
 */

import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface SliderProps
  extends Omit<ComponentProps<"input">, "type" | "value" | "min" | "max" | "step" | "onChange" | "defaultValue"> {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Accessible name; required because the label is usually a sibling. */
  label: string;
  /** Marks the factory or firmware default on the track. */
  defaultMark?: number;
  /** Spoken value, e.g. "12 m/s". */
  valueText?: string;
}

/** Position of `value` on the track, 0-1. */
function fraction(value: number, min: number, max: number): number {
  return max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  defaultMark,
  valueText,
  className,
  disabled,
  ...rest
}: SliderProps) {
  const fill: CSSProperties & Record<"--slider-fill", string> = {
    "--slider-fill": `${fraction(value, min, max) * 100}%`,
  };
  const mark = defaultMark === undefined ? null : fraction(defaultMark, min, max);
  return (
    <span className={cn("relative flex h-8 w-full min-w-0 items-center", disabled && "opacity-50", className)}>
      {mark !== null && (
        <span
          aria-hidden
          // The thumb's centre travels between half a thumb from each end.
          style={{ left: `calc(8px + (100% - 16px) * ${mark})` }}
          className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-text-tertiary"
        />
      )}
      <input
        {...rest}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.target.value))}
        style={fill}
        className="slider-input relative w-full"
      />
    </span>
  );
}
