"use client";

/**
 * Flight phase timeline card — stacked bar + detail list of auto-detected
 * phases (takeoff, climb, cruise, hover, descent, land).
 *
 * @module components/history/detail/tabs/overview/PhasesCard
 */

import { useTranslations } from "next-intl";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { CHART_ERROR, CHART_NEUTRAL, CHART_SUCCESS, CHART_WARNING, SERIES_COLORS } from "@/lib/theme/chart-palette";
import type { FlightPhase } from "@/lib/types";

const PHASE_COLORS: Record<FlightPhase["type"], string> = {
  pre_arm: CHART_NEUTRAL,
  takeoff: CHART_WARNING,
  climb: SERIES_COLORS[0],
  cruise: CHART_SUCCESS,
  hover: SERIES_COLORS[4],
  descent: SERIES_COLORS[5],
  land: CHART_ERROR,
  post_disarm: CHART_NEUTRAL,
};

function fmtPhaseDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m > 0 ? `${m}m${s.toString().padStart(2, "0")}` : `${s}s`;
}

export function PhasesCard({ phases }: { phases: FlightPhase[] }) {
  const t = useTranslations("history.phasesCard");
  const fmt = useUnitFormat();
  const totalMs = phases.reduce((acc, p) => acc + (p.endMs - p.startMs), 0) || 1;
  return (
    <>
      <div className="mb-1.5 flex h-2 w-full shrink-0 overflow-hidden rounded-sm">
        {phases.map((p, i) => (
          <div
            key={i}
            style={{ width: `${((p.endMs - p.startMs) / totalMs) * 100}%`, backgroundColor: PHASE_COLORS[p.type] }}
            title={`${t(p.type)} · ${fmtPhaseDuration(p.endMs - p.startMs)}`}
          />
        ))}
      </div>
      <ul className="grid grid-cols-[1fr_auto_auto_auto] text-xs">
        {phases.map((p, i) => (
          <li key={i} className="col-span-full grid grid-cols-subgrid items-center gap-x-3 py-1">
            <span className="flex min-w-0 items-center gap-1.5 text-text-secondary">
              <span aria-hidden className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: PHASE_COLORS[p.type] }} />
              <span className="truncate">{t(p.type)}</span>
            </span>
            <span className={READING}>{p.maxAlt === undefined ? "" : fmt.altitude(p.maxAlt)}</span>
            <span className={READING}>{p.avgSpeed ? fmt.speed(p.avgSpeed) : ""}</span>
            <span className="text-right font-mono text-text-primary tabular-nums">
              {fmtPhaseDuration(p.endMs - p.startMs)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const READING = "text-right font-mono text-text-tertiary tabular-nums";
