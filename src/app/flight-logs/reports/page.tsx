"use client";

/**
 * Reports page — aggregate KPI dashboard with date-range filter.
 *
 * Shows total hours, distance, flights, battery usage plus breakdown
 * by drone. Reads from the history store.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Page } from "@/components/ui/page";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Stat } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { useHistoryStore } from "@/stores/history-store";
import { useClockStore } from "@/stores/clock-store";
import { computeAggregateKpis } from "./kpis";

type DatePreset = "all" | "7d" | "30d" | "90d" | "year";

const PRESET_DAYS: Record<Exclude<DatePreset, "all">, number> = { "7d": 7, "30d": 30, "90d": 90, year: 365 };

export default function ReportsPage() {
  const t = useTranslations("history");
  const tr = useTranslations("history.reports");
  const fmt = useUnitFormat();
  const records = useHistoryStore((s) => s.records);
  const clockNow = useClockStore((s) => s.now);
  const [preset, setPreset] = useState<DatePreset>("30d");

  const filtered = useMemo(() => {
    // Trashed flights are out of every report until restored.
    const live = records.filter((r) => !r.deleted);
    if (preset === "all") return live;
    const cutoff = clockNow - PRESET_DAYS[preset] * 86_400_000;
    return live.filter((r) => (r.startTime ?? r.date) >= cutoff);
  }, [records, preset, clockNow]);

  const kpis = useMemo(() => computeAggregateKpis(filtered), [filtered]);
  const distance = fmt.parts("distance", kpis.totalDistanceKm * 1000);
  const avgDistance = fmt.parts("distance", kpis.avgDistanceKm === null ? null : kpis.avgDistanceKm * 1000);
  const avgMaxAlt = fmt.parts("altitude", kpis.avgMaxAlt);

  return (
    <div className="h-full w-full overflow-y-auto bg-bg-primary">
      <Page
        variant="wide"
        title={t("reportsTitle")}
        actions={
          <>
            <SegmentedControl
              ariaLabel={t("datePresetLabel")}
              value={preset}
              onChange={setPreset}
              options={[
                { value: "7d", label: t("preset7d") },
                { value: "30d", label: t("preset30d") },
                { value: "90d", label: t("preset90d") },
                { value: "year", label: t("presetYear") },
                { value: "all", label: t("presetAll") },
              ]}
            />
            {/* A link styled as a button: a button inside a link would be two
                nested controls with two tab stops. */}
            <Link
              href="/flight-logs"
              className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-xs font-medium text-text-secondary transition-colors duration-press hover:bg-bg-tertiary hover:text-text-primary focus-ring"
            >
              <ArrowLeft size={14} aria-hidden />
              {t("title")}
            </Link>
          </>
        }
      >
        {filtered.length === 0 ? (
          <Card state="empty" emptyText={t("reportsNoFlights")} className="h-48" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 @min-[900px]:grid-cols-4">
              <Stat label={tr("totalFlights")} value={kpis.totalFlights} />
              <Stat label={tr("totalHours")} value={kpis.totalHours.toFixed(1)} unit="h" />
              <Stat label={tr("totalDistance")} value={distance.value} unit={distance.unit} />
              <Stat label={tr("avgBattery")} value={kpis.avgBatteryUsed?.toFixed(0)} unit="%" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Stat label={tr("avgDuration")} value={kpis.avgDurationMin?.toFixed(1)} unit="min" />
              <Stat label={tr("avgDistance")} value={avgDistance.value} unit={avgDistance.unit} />
              <Stat label={tr("avgMaxAlt")} value={avgMaxAlt.value} unit={avgMaxAlt.unit} />
            </div>
            <Card title={tr("byDrone")} className="h-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border-default text-text-secondary">
                    <th scope="col" className="py-1.5 text-left font-medium">{t("drone")}</th>
                    <th scope="col" className="py-1.5 text-right font-medium">{t("statsFlights")}</th>
                    <th scope="col" className="py-1.5 text-right font-medium">{t("statsHours")}</th>
                  </tr>
                </thead>
                <tbody>
                  {kpis.byDrone.map((d) => (
                    <tr key={d.drone} className="border-b border-border-default last:border-0">
                      <td className="py-1.5 text-text-primary">{d.drone}</td>
                      <td className="py-1.5 text-right font-mono text-text-primary tabular-nums">{d.count}</td>
                      <td className="py-1.5 text-right font-mono text-text-primary tabular-nums">{d.hours.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )}
      </Page>
    </div>
  );
}
