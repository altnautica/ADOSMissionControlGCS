/**
 * @module SimulationHUD
 * @description Momentary readings of the trajectory preview. Every value is
 * computed from the planned path (altitude, commanded speed, geometric
 * heading, distance, time left), never from live telemetry: the title says
 * so, and its help names what the preview does not model.
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import { useMissionStore } from "@/stores/mission-store";
import { useSimulationStore } from "@/stores/simulation-store";
import { useInterpolatedPosition } from "@/hooks/use-interpolated-position";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { HelpTip } from "@/components/ui/help-tip";
import { StatRow } from "@/components/ui/stat";
import { formatEta } from "@/lib/simulation-utils";
import { formatHeading } from "@/lib/telemetry-utils";
import { haversineDistance } from "@/lib/geo/distance";
import { useCameraTriggerCount } from "./CameraTriggerEntities";

export function SimulationHUD() {
  const waypoints = useMissionStore((s) => s.waypoints);
  const totalDuration = useSimulationStore((s) => s.totalDuration);
  const playbackState = useSimulationStore((s) => s.playbackState);
  const t = useTranslations("simulate");
  const fmt = useUnitFormat();
  const { pos, elapsed } = useInterpolatedPosition();
  const photoCount = useCameraTriggerCount(waypoints);

  if (waypoints.length === 0) return null;

  const next = waypoints[pos.currentWaypointIndex + 1];
  const holding = pos.speed === 0 && playbackState === "playing" && elapsed > 0 && elapsed < totalDuration;

  return (
    <FloatingPanel corner="top-right" layer="overlay" padded={false} className="w-44 px-3 py-2">
      <div className="flex items-center gap-1.5 pb-0.5 text-xs font-medium text-text-primary">
        {t("preview")}
        <HelpTip subject={t("preview")}>{t("previewHelp")}</HelpTip>
      </div>
      <StatRow label={t("waypoint")} value={`${pos.currentWaypointIndex + 1}/${waypoints.length}`} />
      <StatRow label={t("altitude")} value={fmt.altitude(pos.alt)} />
      {/* The commanded speed along the path, as the leg timing uses it. */}
      <StatRow
        label={t("speed")}
        value={holding ? t("holding") : fmt.speed(pos.speed)}
        text={holding}
        tone={holding ? "warning" : "default"}
      />
      <StatRow label={t("heading")} value={formatHeading(pos.heading)} />
      <StatRow
        label={t("toNext")}
        value={next && fmt.distance(haversineDistance(pos.lat, pos.lon, next.lat, next.lon))}
      />
      <StatRow label={t("remaining")} value={formatEta(Math.max(0, totalDuration - elapsed))} />
      {photoCount > 0 && <StatRow label={t("photos")} value={photoCount} />}
    </FloatingPanel>
  );
}
