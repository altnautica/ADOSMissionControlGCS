"use client";

/**
 * @module history/HistoryStatsBar
 * @description Totals of the flights the list currently shows, beside the page
 * title.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { FlightRecord } from "@/lib/types";
import { formatDecimal } from "@/lib/i18n/format";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { computeAggregateKpis } from "@/app/flight-logs/reports/kpis";

export function HistoryStatsBar({ records }: { records: FlightRecord[] }) {
  const t = useTranslations("history");
  const locale = useLocale();
  const fmt = useUnitFormat();

  // Same aggregates as Reports. Battery is the mean per flight: battery
  // percentages from different flights do not add up to anything.
  const kpis = useMemo(() => computeAggregateKpis(records), [records]);
  const stats = [
    [t("statsFlights"), kpis.totalFlights.toString()],
    [t("statsHours"), formatDecimal(kpis.totalHours, 1, locale)],
    [t("statsDistance"), fmt.distance(kpis.totalDistanceKm * 1000)],
    [t("statsBatteryAvg"), kpis.avgBatteryUsed === null ? "—" : `${formatDecimal(kpis.avgBatteryUsed, 0, locale)}%`],
  ];

  return (
    <dl data-testid="history-stats-bar" className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-0.5 text-xs">
      {stats.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-1.5">
          <dt className="text-text-tertiary">{label}</dt>
          <dd className="font-mono font-medium text-text-primary tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
