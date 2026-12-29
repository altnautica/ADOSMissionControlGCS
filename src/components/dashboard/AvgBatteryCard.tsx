"use client";

/**
 * @module dashboard/AvgBatteryCard
 * @description Fleet battery summary: average, lowest pack and low count.
 *
 * Only a current reading counts; which rows and packs qualify is decided once
 * by `selectFleetSummary`. With no reading at all the card says so instead of
 * showing 0% / 0.0V.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { fleetSummaryEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import { selectFleetSummary } from "@/stores/node-registry/fleet-summary";
import { batteryBand, useBatteryThresholds } from "@/lib/battery-bands";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { StatRow } from "@/components/ui/stat";
import { CardHeadline } from "./CardHeadline";

export function AvgBatteryCard() {
  const t = useTranslations("dashboard");
  const drones = useFleetDrones(selectFleet, fleetSummaryEqual);
  const profiles = useDroneMetadataStore((s) => s.profiles);
  const thresholds = useBatteryThresholds();

  const { reporting, averagePct, averageVoltage, lowest, lowCount } =
    selectFleetSummary(drones, thresholds).battery;

  if (averagePct === null || averageVoltage === null || lowest === null) {
    return (
      <Card
        title={t("avgBattery.title")}
        trailing={<CardHeadline value={null} label={t("avgBattery.average")} />}
        state="empty"
        emptyText={t("avgBattery.noneReporting")}
      />
    );
  }

  const lowestBand = batteryBand(lowest.remaining, thresholds);
  const lowestName = profiles[lowest.drone.id]?.displayName ?? lowest.drone.name;

  return (
    <Card
      title={t("avgBattery.title")}
      trailing={<CardHeadline value={`${Math.round(averagePct)}%`} label={t("avgBattery.average")} />}
    >
      <Meter
        bare
        badWhen="low"
        warn={thresholds.warningPct}
        crit={thresholds.criticalPct}
        label={t("avgBattery.average")}
        value={averagePct}
      />
      <StatRow label={t("avgBattery.average")} value={`${averageVoltage.toFixed(1)}V`} />
      <StatRow
        label={t("avgBattery.lowestLabel", { name: lowestName })}
        value={`${Math.round(lowest.remaining)}%`}
        hint={`${lowest.voltage.toFixed(1)}V`}
        // The value is short, so the drone's name may take the width.
        className="[&>div>span:first-child]:max-w-[80%]"
        tone={lowestBand === "critical" ? "error" : lowestBand === "warning" ? "warning" : "default"}
      />
      <StatRow
        text
        label={t("avgBattery.reportingCount", { count: reporting.length })}
        value={t("avgBattery.lowCount", { count: lowCount })}
        tone={lowCount > 0 ? "warning" : "muted"}
      />
    </Card>
  );
}
