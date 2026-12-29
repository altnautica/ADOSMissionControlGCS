"use client";

/**
 * @module ui/meter
 * @description A horizontal level bar with an optional label row. Colour marks
 * only what is abnormal: the fill turns amber and red as the value enters its
 * bands. An absent value is an empty track and a dash, never 0 %.
 * @license GPL-3.0-only
 */

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { NO_VALUE } from "./stat";

interface MeterProps {
  /** 0-100, or null/undefined when nobody reported it. */
  value: number | null | undefined;
  label: string;
  icon?: LucideIcon;
  /** Second line: what the percentage is made of. */
  detail?: ReactNode;
  /** `high`: a full bar is bad (load, memory). `low`: an empty bar is bad
   * (battery, storage left). `none`: progress, never coloured as a fault. */
  badWhen?: "high" | "low" | "none";
  warn?: number;
  crit?: number;
  /** The value is the last one known, not a current one. */
  stale?: boolean;
  /** Bar only; the label still names it for assistive technology. */
  bare?: boolean;
  /** Decimals in the readout. */
  digits?: number;
  className?: string;
}

function fillClass({ value, badWhen, warn, crit, stale }: {
  value: number;
  badWhen: "high" | "low" | "none";
  warn: number;
  crit: number;
  stale?: boolean;
}): string {
  if (stale) return "bg-text-tertiary/60";
  const past = (limit: number) => (badWhen === "high" ? value >= limit : value <= limit);
  if (badWhen !== "none") {
    if (past(crit)) return "bg-status-error";
    if (past(warn)) return "bg-status-warning";
  }
  return "bg-accent-primary";
}

export function Meter({
  value,
  label,
  icon: Icon,
  detail,
  badWhen = "high",
  warn = badWhen === "low" ? 30 : 70,
  crit = badWhen === "low" ? 15 : 90,
  stale,
  bare = false,
  digits = 0,
  className,
}: MeterProps) {
  const known = value != null && Number.isFinite(value);
  const clamped = known ? Math.max(0, Math.min(100, value)) : 0;
  const readout = known ? `${clamped.toFixed(digits)}%` : NO_VALUE;
  return (
    <div className={cn("min-w-0", className)}>
      {!bare && (
        <div className="mb-1 flex items-center justify-between gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 text-text-secondary">
            {Icon && <Icon size={12} className="shrink-0 text-text-tertiary" aria-hidden />}
            <span className="truncate">{label}</span>
          </span>
          <span className={cn("font-mono tabular-nums", known && !stale ? "text-text-primary" : "text-text-tertiary")}>
            {readout}
          </span>
        </div>
      )}
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round(clamped) : undefined}
        aria-valuetext={readout}
        className="h-1.5 overflow-hidden rounded-full bg-bg-tertiary"
      >
        <div
          className={cn(
            "h-full origin-left rounded-full transition-transform duration-panel ease-out",
            fillClass({ value: clamped, badWhen, warn, crit, stale }),
          )}
          style={{ transform: `scaleX(${clamped / 100})` }}
        />
      </div>
      {detail && <p className="mt-1 text-2xs break-words text-text-tertiary tabular-nums">{detail}</p>}
    </div>
  );
}
