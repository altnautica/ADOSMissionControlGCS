/**
 * @module SimulationPanel
 * @description Right-side panel for simulation mode: mission totals and
 * profiles, the waypoint list, past runs and the keyboard reference.
 * @license GPL-3.0-only
 */

"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, FileDown, Pencil } from "lucide-react";
import type { Waypoint } from "@/lib/types";
import { currentExportOptions } from "@/lib/mission-io";
import { exportWaypointsFormat } from "@/lib/mission-io-formats";
import { applyTransit } from "@/lib/mission/transit";
import { useSimulationStore } from "@/stores/simulation-store";
import { useInterpolatedPosition } from "@/hooks/use-interpolated-position";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { useMissionStore } from "@/stores/mission-store";
import { usePlannerStore } from "@/stores/planner-store";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { SimulationStatsGrid } from "./SimulationStatsGrid";
import { SimulationWaypointList } from "./SimulationWaypointList";
import { SimulationControls } from "./SimulationControls";

interface SimulationPanelProps {
  waypoints: Waypoint[];
  onClose: () => void;
}

export function SimulationPanel({ waypoints, onClose }: SimulationPanelProps) {
  const router = useRouter();
  const t = useTranslations("simulate");
  const { toast } = useToast();

  const totalDuration = useSimulationStore((s) => s.totalDuration);
  const seek = useSimulationStore((s) => s.seek);
  const planName = usePlanLibraryStore((s) => s.plans.find((p) => p.id === s.activePlanId)?.name);
  const { pos, flightPlan, elapsed } = useInterpolatedPosition();
  const progressPct = totalDuration > 0 ? Math.min(100, (elapsed / totalDuration) * 100) : 0;

  // When each waypoint is first reached, for its ETA and for seeking to it.
  const arrivalTimes = useMemo(() => {
    const times: Array<number | undefined> = new Array(waypoints.length).fill(undefined);
    let start = 0;
    for (const seg of flightPlan.segments) {
      if (times[seg.toIndex] === undefined && seg.toIndex !== seg.fromIndex) times[seg.toIndex] = seg.cumulativeDuration;
      if (seg.kind === "climb" && times[seg.fromIndex] === undefined) times[seg.fromIndex] = start;
      start = seg.cumulativeDuration;
    }
    return times;
  }, [flightPlan.segments, waypoints.length]);

  const handleExport = () => {
    const mission = useMissionStore.getState();
    // The file carries the transit legs the vehicle flies.
    const flown = applyTransit(mission.waypoints, mission.transitAltM, {
      homeGroundElevation: mission.plannedHome?.groundAmsl,
      defaultFrame: usePlannerStore.getState().defaultFrame,
    });
    exportWaypointsFormat(flown, planName ?? "simulation", currentExportOptions());
    toast(t("exported"), "success");
  };

  const handleSeekToWaypoint = (wpIndex: number) => {
    const arrival = wpIndex === 0 ? 0 : arrivalTimes[wpIndex];
    if (arrival !== undefined) seek(arrival);
  };

  return (
    <div className="flex w-80 shrink-0 flex-col border-l border-border-default bg-bg-secondary">
      <div className="flex shrink-0 items-center gap-2 border-b border-border-default py-1.5 pr-1.5 pl-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-display font-semibold text-text-primary">{t("title")}</h2>
          {planName && <p className="truncate text-xs text-text-tertiary" title={planName}>{planName}</p>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          icon={<Pencil size={14} />}
          aria-label={t("editInPlanner")}
          title={t("editInPlanner")}
          onClick={() => router.push("/plan")}
        />
        <Button
          variant="ghost"
          size="icon"
          icon={<FileDown size={14} />}
          aria-label={t("exportWaypoints")}
          title={t("exportWaypoints")}
          onClick={handleExport}
        />
        <Button
          variant="ghost"
          size="icon"
          icon={<ChevronRight size={14} />}
          aria-label={t("hidePanel")}
          title={t("hidePanel")}
          onClick={onClose}
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        <SimulationStatsGrid
          waypoints={waypoints}
          flightPlan={flightPlan}
          totalDuration={totalDuration}
          progressPct={progressPct}
        />
        <SimulationWaypointList
          waypoints={waypoints}
          currentIndex={pos.currentWaypointIndex}
          elapsed={elapsed}
          arrivalTimes={arrivalTimes}
          onSeekToWaypoint={handleSeekToWaypoint}
        />
        <SimulationControls />
      </div>
    </div>
  );
}
