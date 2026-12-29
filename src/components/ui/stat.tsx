"use client";

/**
 * @module ui/stat
 * @description One reading, in the two shapes the app uses: `Stat` is a tile
 * (large value, small label) and `StatRow` a label with its value at the far
 * end. A null or undefined value is a reading nobody sent: it shows a dash and
 * takes no threshold colour, so it never reads as zero or as healthy.
 * @license GPL-3.0-only
 */

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { StatusLevel } from "@/lib/status-level";
import { HelpTip } from "./help-tip";
import { StatusDot } from "./status-dot";

/** Shown for a reading the source did not report. */
export const NO_VALUE = "—";

export type StatTone = "default" | "muted" | "success" | "warning" | "serious" | "error" | "accent";

const TONE_TEXT: Record<StatTone, string> = {
  default: "text-text-primary",
  muted: "text-text-tertiary",
  success: "text-status-success",
  warning: "text-status-warning",
  serious: "text-status-serious",
  error: "text-status-error",
  accent: "text-accent-primary",
};

export interface StatThresholds {
  warn: number;
  crit: number;
}

/** Tone of a reading that is worse the higher it is. */
export function toneAbove(value: number | null | undefined, { warn, crit }: StatThresholds): StatTone {
  if (value == null) return "muted";
  if (value > Math.max(warn, crit)) return "error";
  return value > warn ? "warning" : "default";
}

interface ReadingProps {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  tone?: StatTone;
  /** The value is the last one known, not a current one. */
  stale?: boolean;
  /** Explanation behind an info icon; needs a string label to name it. */
  help?: ReactNode;
}

function isMissing(value: ReactNode): boolean {
  return value === null || value === undefined || value === "";
}

function toneClass({ value, tone = "default", stale }: ReadingProps): string {
  return isMissing(value) || stale ? TONE_TEXT.muted : TONE_TEXT[tone];
}

export function Stat({
  icon: Icon,
  level,
  hint,
  className,
  wrapValue = false,
  surface = "card",
  ...reading
}: ReadingProps & {
  icon?: LucideIcon;
  level?: StatusLevel;
  hint?: ReactNode;
  className?: string;
  /** A word value (a state, not a number): sans text that wraps, as its label
   *  does. In a grid the tiles of a row share their label and value rows, so
   *  the values line up whatever wraps beside them. */
  wrapValue?: boolean;
  /** `card` stands on its own; `inset` sits inside a card. */
  surface?: "card" | "inset";
}) {
  const { label, value, unit, help } = reading;
  const missing = isMissing(value);
  return (
    <div
      className={cn(
        "h-full min-w-0 gap-1",
        wrapValue ? "row-span-2 grid grid-rows-subgrid" : "flex flex-col justify-between",
        surface === "card"
          ? "rounded-lg border border-border-default bg-bg-secondary p-3"
          : "rounded-md bg-bg-tertiary/50 px-2.5 py-2",
        className,
      )}
    >
      <div className={cn("flex gap-1.5 text-2xs text-text-tertiary", wrapValue ? "items-start" : "items-center")}>
        {Icon && <Icon size={12} className="shrink-0" aria-hidden />}
        <span className={wrapValue ? "min-w-0 break-words" : "truncate"}>{label}</span>
        {help && typeof label === "string" && <HelpTip subject={label} className="-my-1 self-center">{help}</HelpTip>}
        {level && <StatusDot status={level} size="xs" className="ml-auto" />}
      </div>
      <div
        className={cn(
          toneClass(reading),
          wrapValue
            ? "text-sm leading-tight font-medium break-words"
            : cn("truncate font-mono font-semibold tabular-nums", surface === "card" ? "text-lg" : "text-sm"),
        )}
      >
        {missing ? NO_VALUE : value}
        {!missing && unit && <span className="ml-0.5 text-2xs font-normal text-text-tertiary">{unit}</span>}
      </div>
      {hint && <div className="truncate text-2xs text-text-tertiary">{hint}</div>}
    </div>
  );
}

export function StatRow({
  icon: Icon,
  hint,
  text = false,
  className,
  ...reading
}: ReadingProps & {
  icon?: LucideIcon;
  hint?: ReactNode;
  /** The value is words, not a number or an identifier. */
  text?: boolean;
  className?: string;
}) {
  const { label, value, unit, help } = reading;
  const missing = isMissing(value);
  return (
    <div className={cn("min-w-0 py-1", className)}>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        {/* The name is kept whole; a long value wraps. */}
        <span className="flex max-w-[60%] min-w-0 shrink-0 items-baseline gap-1.5 text-text-secondary">
          {Icon && <Icon size={12} className="shrink-0 self-center text-text-tertiary" aria-hidden />}
          <span className="min-w-0 break-words">{label}</span>
          {help && typeof label === "string" && <HelpTip subject={label} className="-my-1 self-center">{help}</HelpTip>}
        </span>
        <span
          className={cn("min-w-0 text-right break-words", !text && "font-mono tabular-nums", toneClass(reading))}
        >
          {missing ? NO_VALUE : value}
          {!missing && unit && <span className="ml-0.5 text-2xs text-text-tertiary">{unit}</span>}
        </span>
      </div>
      {hint && <p className="mt-0.5 text-2xs text-text-tertiary">{hint}</p>}
    </div>
  );
}
