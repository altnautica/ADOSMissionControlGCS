/**
 * @module SimulationWaypointList
 * @description Every waypoint with its altitude and the time left until it is
 * reached; a press seeks playback to it. The waypoint being flown to is marked.
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import type { Waypoint } from "@/lib/types";
import { formatEta } from "@/lib/simulation-utils";
import { PropertySection } from "@/components/ui/property-section";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { cn } from "@/lib/utils";

interface SimulationWaypointListProps {
  waypoints: Waypoint[];
  /** Index of the waypoint playback has reached. */
  currentIndex: number;
  elapsed: number;
  /** Seconds into the flight each waypoint is first reached; undefined when it is never flown to. */
  arrivalTimes: Array<number | undefined>;
  onSeekToWaypoint: (wpIndex: number) => void;
}

export function SimulationWaypointList({
  waypoints,
  currentIndex,
  elapsed,
  arrivalTimes,
  onSeekToWaypoint,
}: SimulationWaypointListProps) {
  const t = useTranslations("simulate");
  const fmt = useUnitFormat();

  return (
    <PropertySection title={t("waypoints")}>
      <ul className="-mx-1.5 flex flex-col">
        {waypoints.map((wp, i) => {
          const arrival = arrivalTimes[i];
          const isCurrent = i === currentIndex;
          const reached = i < currentIndex;
          return (
            <li key={wp.id}>
              <button
                type="button"
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => onSeekToWaypoint(i)}
                className={cn(
                  "grid h-7 w-full cursor-pointer grid-cols-[5.5rem_1fr_auto_3.25rem] items-center gap-2 rounded-md px-1.5 text-left text-xs whitespace-nowrap transition-colors duration-press focus-ring",
                  isCurrent ? "bg-accent-primary/10" : "hover:bg-bg-tertiary",
                )}
              >
                <span className={reached ? "text-text-tertiary" : "text-text-primary"}>
                  {t("waypointNumber", { n: i + 1 })}
                </span>
                <span className="font-mono text-text-secondary tabular-nums">{fmt.altitude(wp.alt)}</span>
                <span className="font-mono text-2xs text-text-tertiary tabular-nums">
                  {(wp.holdTime ?? 0) > 0 && t("holdSeconds", { seconds: wp.holdTime ?? 0 })}
                </span>
                <span className="flex justify-end font-mono text-text-secondary tabular-nums">
                  {reached ? (
                    <Check size={12} role="img" aria-label={t("reached")} className="text-status-success" />
                  ) : isCurrent ? (
                    <span className="font-sans text-accent-primary">{t("active")}</span>
                  ) : arrival === undefined ? (
                    "—"
                  ) : (
                    formatEta(Math.max(0, arrival - elapsed))
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </PropertySection>
  );
}
