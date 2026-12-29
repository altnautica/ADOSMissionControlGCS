"use client";

/**
 * @module shared/LiveChart
 * @description Lines over time that fill whatever box holds them. The newest
 * value of each line is beside its name. A missing value is a gap, never a
 * line drawn across it.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CHART_ERROR, CHART_GRID, CHART_WARNING } from "@/lib/theme/chart-palette";
import { cn } from "@/lib/utils";

export interface LivePoint {
  t: number;
  /** Null when the sample carried no value. */
  v: number | null;
}

export interface LiveSeries {
  label: string;
  color: string;
  /** Oldest first. */
  data: readonly LivePoint[];
}

/** A level worth marking: a limit, or the middle of a range. */
export interface LiveMark {
  value: number;
  tone?: "warning" | "error";
}

const W = 1000;
const H = 200;
const PAD = 6;
const TONES = { warning: CHART_WARNING, error: CHART_ERROR };

export function LiveChart({ series, unit = "", digits = 1, min, max, marks = [], className }: {
  series: readonly LiveSeries[];
  unit?: string;
  /** Decimals of the values and the scale. */
  digits?: number;
  /** Fixed ends of the scale; without them it follows the data. */
  min?: number;
  max?: number;
  marks?: readonly LiveMark[];
  className?: string;
}) {
  const t = useTranslations("shared.liveChart");
  const drawn = useMemo(() => {
    let [from, to, low, high] = [Infinity, -Infinity, min ?? Infinity, max ?? -Infinity];
    for (const { data } of series) {
      for (const { t: at, v } of data) {
        if (v === null) continue;
        from = Math.min(from, at);
        to = Math.max(to, at);
        if (min === undefined) low = Math.min(low, v);
        if (max === undefined) high = Math.max(high, v);
      }
    }
    if (!(to > from)) return null;
    // A flat line runs through the middle instead of along the edge.
    if (high <= low) [low, high] = [low - 1, high + 1];
    const x = (at: number) => ((at - from) / (to - from)) * W;
    const y = (v: number) => H - PAD - ((Math.min(high, Math.max(low, v)) - low) / (high - low)) * (H - 2 * PAD);
    const paths = series.map(({ data }) => {
      let path = "";
      let open = false;
      for (const { t: at, v } of data) {
        if (v !== null) path += `${open ? "L" : "M"}${x(at).toFixed(1)} ${y(v).toFixed(1)}`;
        open = v !== null;
      }
      return path;
    });
    return { low, high, seconds: (to - from) / 1000, paths, y };
  }, [series, min, max]);

  const named = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toFixed(digits)}${unit && ` ${unit}`}`);
  return (
    <div className={cn("flex h-full min-h-0 w-full flex-col gap-1", className)}>
      <div className="flex flex-wrap items-baseline gap-x-4 text-2xs text-text-tertiary">
        {series.map((line) => (
          <span key={line.label} className="flex items-baseline gap-1.5">
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: line.color }} />
            {line.label}
            <span className="font-mono text-xs tabular-nums text-text-primary">{named(line.data.at(-1)?.v)}</span>
          </span>
        ))}
      </div>
      {drawn ? (
        <div className="flex min-h-0 flex-1 gap-1.5">
          <div className="flex min-w-9 flex-col justify-between pb-4 text-right font-mono text-2xs tabular-nums text-text-tertiary">
            <span>{drawn.high.toFixed(digits)}</span>
            <span>{drawn.low.toFixed(digits)}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-md bg-bg-tertiary/50">
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={series.map((line) => `${line.label} ${named(line.data.at(-1)?.v)}`).join(", ")} className="absolute inset-0 h-full w-full">
                {marks.filter(({ value }) => value >= drawn.low && value <= drawn.high).map(({ value, tone }) => (
                  <path key={value} d={`M0 ${drawn.y(value)}H${W}`} stroke={tone ? TONES[tone] : CHART_GRID} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
                ))}
                {drawn.paths.map((path, i) => (
                  <path key={series[i].label} d={path} fill="none" stroke={series[i].color} strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                ))}
              </svg>
            </div>
            {/* The time the plot spans, on a line of its own so that it covers no data. */}
            <span className="h-4 shrink-0 text-2xs leading-4 tabular-nums text-text-tertiary">{t("seconds", { s: Math.round(drawn.seconds) })}</span>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center rounded-md bg-bg-tertiary/50 text-xs text-text-tertiary">{t("waiting")}</div>
      )}
    </div>
  );
}
