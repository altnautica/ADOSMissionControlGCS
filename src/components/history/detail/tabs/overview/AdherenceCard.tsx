"use client";

/**
 * Mission adherence card — deviation + waypoint progress vs planned route.
 *
 * @module components/history/detail/tabs/overview/AdherenceCard
 */

import { useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import { StatRow, toneAbove } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import type { MissionAdherence } from "@/lib/types";

/** Cross-track error, in metres, at which a flight reads as off its route. */
const TRACK_ERROR_M = { warn: 20, crit: 50 };

export function AdherenceCard({
  adherence,
  missionName,
}: {
  adherence: MissionAdherence;
  missionName?: string;
}) {
  const t = useTranslations("history.adherenceCard");
  const fmt = useUnitFormat();
  const { waypointsReached, totalWaypoints, maxCrossTrackErrorM: maxError, deviationSegments } = adherence;
  const tone = toneAbove(maxError, TRACK_ERROR_M);
  const verdict =
    maxError > TRACK_ERROR_M.crit ? "significant" : maxError > TRACK_ERROR_M.warn ? "moderate" : "close";

  return (
    <>
      {missionName && <StatRow text icon={MapPin} label={t("mission")} value={missionName} />}
      <StatRow
        label={t("waypoints")}
        value={
          totalWaypoints > 0
            ? `${waypointsReached}/${totalWaypoints} (${Math.round((waypointsReached / totalWaypoints) * 100)}%)`
            : undefined
        }
      />
      <StatRow
        label={t("maxXTE")}
        value={fmt.distance(maxError)}
        tone={tone}
        hint={maxError > 0 ? t(verdict) : undefined}
      />
      <StatRow label={t("meanXTE")} value={fmt.distance(adherence.meanCrossTrackErrorM)} />
      {deviationSegments && deviationSegments.length > 0 && (
        <StatRow label={t("deviations")} value={deviationSegments.length} />
      )}
    </>
  );
}
