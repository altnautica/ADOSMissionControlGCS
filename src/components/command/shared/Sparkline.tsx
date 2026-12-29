"use client";

/**
 * @module Sparkline
 * @description A small percentage history: a filled line on a fixed 0 to 100
 * scale, so two neighbours can be compared by eye. `Sparkline` draws the values
 * it is given; `LoadHistory` is one agent-system ring with its label and latest
 * value. Fewer than two samples draws the baseline and says it is waiting, so
 * the space it takes never appears later.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { NO_VALUE } from "@/components/ui/stat";
import { cn } from "@/lib/utils";

const W = 100;
const H = 32;

/** The line through `values`, newest at the right edge. */
function linePath(values: readonly number[]): string {
  const step = W / (values.length - 1);
  return values
    .map((v, i) => {
      const y = H - (Math.max(0, Math.min(100, v)) / 100) * (H - 2) - 1;
      return `${i === 0 ? "M" : "L"}${(i * step).toFixed(2)},${y.toFixed(2)}`;
    })
    .join("");
}

export function Sparkline({
  values,
  label,
  className,
}: {
  values: readonly number[];
  /** Names the chart for assistive technology. */
  label: string;
  /** Sets the colour (`text-*`) and the height. */
  className?: string;
}) {
  const path = useMemo(() => (values.length >= 2 ? linePath(values) : null), [values]);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className={cn("block w-full", className)}
    >
      <line
        x1={0}
        x2={W}
        y1={H - 0.5}
        y2={H - 0.5}
        stroke="var(--alt-border-default)"
        vectorEffect="non-scaling-stroke"
      />
      {path && (
        <>
          <path d={`${path}L${W},${H}L0,${H}Z`} fill="currentColor" opacity={0.14} />
          <path
            d={path}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
    </svg>
  );
}

/** History rings on the agent-system store; each doubles as its `agent.*` label key. */
export type LoadSeries = "cpuHistory" | "memoryHistory";

export function LoadHistory({
  series,
  stale,
  className,
}: {
  series: LoadSeries;
  /** The agent stopped reporting: the line is the past, not a live reading. */
  stale: boolean;
  className?: string;
}) {
  const t = useTranslations("agent");
  const values = useAgentSystemStore((s) => s[series]);
  const label = t(series);
  const latest = values.at(-1);
  return (
    <div className={cn("flex min-w-0 flex-col rounded-md bg-bg-tertiary/50 px-2.5 py-2", className)}>
      <div className="mb-1 flex items-center justify-between gap-2 text-2xs text-text-tertiary">
        <span className="truncate">{label}</span>
        <span className="font-mono tabular-nums">
          {stale ? t("sparklinePaused") : latest === undefined ? NO_VALUE : `${latest.toFixed(0)}%`}
        </span>
      </div>
      <Sparkline
        values={values}
        label={label}
        // Takes the height its card has left over.
        className={cn("h-10 shrink-0 grow", stale ? "text-text-tertiary" : series === "cpuHistory" ? "text-accent-primary" : "text-text-secondary")}
      />
    </div>
  );
}
