"use client";

/**
 * Wind estimate section — derived from airspeed against ground speed.
 *
 * @module components/history/detail/tabs/overview/WindCard
 */

import { useTranslations } from "next-intl";
import { Wind } from "lucide-react";
import { StatRow } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import type { WindEstimate } from "@/lib/types";

const COMPASS_LABELS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
] as const;

export function WindCard({ wind, hasMetar }: { wind: WindEstimate; hasMetar: boolean }) {
  const t = useTranslations("history.windCard");
  const fmt = useUnitFormat();
  const compass = COMPASS_LABELS[Math.round(wind.fromDirDeg / 22.5) % 16];
  return (
    <StatRow
      icon={Wind}
      label={t("windEstimatedFromFC")}
      value={`${fmt.speed(wind.speedMs)} · ${wind.fromDirDeg}° ${compass}`}
      hint={t("basis", {
        method: t(wind.method === "vfr_diff" ? "methodTrack" : "methodFc"),
        count: wind.sampleCount,
      })}
      help={hasMetar ? t("metarWindShownAboveIs") : undefined}
    />
  );
}
