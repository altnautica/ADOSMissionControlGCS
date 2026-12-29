"use client";

/**
 * @module fc/visuals/VisualFrame
 * @description The surface every configuration drawing sits on: an SVG that
 * fills whatever holds it, named for assistive technology, with a note while
 * no live reading moves it.
 * @license GPL-3.0-only
 */

import type { ReactNode, Ref } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { FcValues } from "./types";

export function VisualFrame({ label, width = 400, height = 300, note, interactive, children, className }: {
  /** Names the drawing and says what it reads now. */
  label: string;
  /** Drawing units; a drawing beside the settings is shown at about 0.9 of them. */
  width?: number;
  height?: number;
  /** Marks the element shown while nothing live moves the drawing. */
  note?: Ref<HTMLSpanElement>;
  /** Holds handles the operator moves, which an image would hide. */
  interactive?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations("common");
  return (
    <div className={cn("relative h-full min-h-[220px] w-full", className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role={interactive ? "group" : "img"}
        aria-label={label}
        className="absolute inset-0 h-full w-full select-none"
      >
        {children}
      </svg>
      {note !== undefined && (
        <span
          ref={note}
          className="absolute bottom-1 right-1 rounded bg-bg-tertiary/80 px-1.5 py-0.5 text-2xs text-text-tertiary"
        >
          {t("noLiveData")}
        </span>
      )}
    </div>
  );
}

/** Text in a drawing. The size is in drawing units; the default comes out at 11 px or more beside the settings. */
export function Label({ x, y, children, anchor = "middle", tone = "muted", size = 12.5, bold, outlined, textRef }: {
  x: number;
  y: number;
  children?: ReactNode;
  anchor?: "start" | "middle" | "end";
  tone?: "ink" | "muted" | "accent" | "warn" | "crit" | "good";
  size?: number;
  bold?: boolean;
  /** Edged in the card's colour, wide enough to close the gap between two words, for text that stands on a line. */
  outlined?: boolean;
  textRef?: Ref<SVGTextElement>;
}) {
  // Readings are set in the mono face so they do not jitter; names are not.
  const reading = textRef !== undefined || (typeof children === "string" && /^[-+—\d]/.test(children)) || typeof children === "number";
  return (
    <text
      ref={textRef}
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline="central"
      fontSize={size}
      fontWeight={bold ? 600 : undefined}
      paintOrder={outlined ? "stroke" : undefined}
      strokeWidth={outlined ? 8 : undefined}
      strokeLinejoin={outlined ? "round" : undefined}
      className={cn(FILL[tone], outlined && "stroke-bg-secondary", reading && "font-mono")}
    >
      {children}
    </text>
  );
}

const FILL = {
  ink: "fill-text-primary",
  muted: "fill-text-tertiary",
  accent: "fill-accent-primary",
  warn: "fill-status-warning",
  crit: "fill-status-error",
  good: "fill-status-success",
} as const;

/** The value of the first name the vehicle has: firmwares name one thing differently. */
export function firstOf(values: FcValues, ...names: string[]): { name: string; value: number } | null {
  for (const name of names) {
    const value = values.get(name);
    if (value !== undefined) return { name, value };
  }
  return null;
}

/** A setting for display: a dash when the vehicle did not report it. */
export const shown = (value: number | null | undefined, unit = "", digits = 0): string =>
  value === null || value === undefined ? "—" : `${value.toFixed(digits)}${unit === "°" ? unit : unit && ` ${unit}`}`;
