/**
 * @module SimulationStatsGrid
 * @description Mission totals, playback progress, and the altitude or terrain
 * profile for the simulation panel. The momentary readings live on the map's
 * own readout, not here.
 * @license GPL-3.0-only
 */

"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import type { Waypoint } from "@/lib/types";
import type { FlightPlan } from "@/lib/simulation-utils";
import { formatEta } from "@/lib/simulation-utils";
import { Meter } from "@/components/ui/meter";
import { PropertySection } from "@/components/ui/property-section";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Stat } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { AltitudeProfile } from "./AltitudeProfile";

// The chart library loads when the terrain profile is first shown.
const TerrainProfileChart = dynamic(
  () => import("@/components/planner/TerrainProfileChart").then((m) => m.TerrainProfileChart),
  { ssr: false },
);

interface SimulationStatsGridProps {
  waypoints: Waypoint[];
  flightPlan: FlightPlan;
  totalDuration: number;
  progressPct: number;
}

export function SimulationStatsGrid({
  waypoints,
  flightPlan,
  totalDuration,
  progressPct,
}: SimulationStatsGridProps) {
  const t = useTranslations("simulate");
  const fmt = useUnitFormat();
  const [profile, setProfile] = useState<"altitude" | "terrain">("altitude");
  const distance = fmt.parts("distance", flightPlan.totalDistance);

  return (
    <>
      <div className="flex flex-col gap-2 p-3">
        <div className="grid grid-cols-3 gap-2">
          <Stat surface="inset" label={t("duration")} value={formatEta(totalDuration)} />
          <Stat surface="inset" label={t("distance")} value={distance.value} unit={distance.unit} />
          <Stat surface="inset" label={t("waypoints")} value={waypoints.length} />
        </div>
        <Meter badWhen="none" label={t("progress")} value={progressPct} />
      </div>
      {waypoints.length >= 2 && (
        <PropertySection
          title={t("profile")}
          action={
            <SegmentedControl
              size="sm"
              ariaLabel={t("profile")}
              value={profile}
              onChange={setProfile}
              options={[
                { value: "altitude", label: t("altitude") },
                { value: "terrain", label: t("terrain") },
              ]}
            />
          }
        >
          {profile === "altitude" ? (
            <AltitudeProfile waypoints={waypoints} flightPlan={flightPlan} />
          ) : (
            <TerrainProfileChart waypoints={waypoints} />
          )}
        </PropertySection>
      )}
    </>
  );
}
