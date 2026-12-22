"use client";

/**
 * @module history/detail/tabs/OverviewTab
 * @description The flight at a glance: headline numbers in one strip, then a
 * card per kind of information, in as many columns as the panel has room for.
 * A card is shown only when the flight recorded that information.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Stat, StatRow } from "@/components/ui/stat";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { formatCoord, formatDecimal } from "@/lib/i18n/format";
import { formatDate, formatDuration, formatTime } from "@/lib/utils";
import type { FlightRecord } from "@/lib/types";

import { AdherenceCard } from "./overview/AdherenceCard";
import { ConditionsCard } from "./overview/ConditionsCard";
import { GeofenceCard } from "./overview/GeofenceCard";
import { PhasesCard } from "./overview/PhasesCard";
import { PreflightCard } from "./overview/PreflightCard";
import { SummaryCard } from "./overview/SummaryCard";
import { WindCard } from "./overview/WindCard";

export function OverviewTab({ record }: { record: FlightRecord }) {
  return (
    <div className="@container flex flex-col gap-3">
      <Metrics record={record} />
      <div className="grid grid-cols-1 gap-3 @min-[720px]:grid-cols-2 @min-[1180px]:grid-cols-3">
        <FlightInfo record={record} />
        <SummaryCard record={record} />
        <OptionalCards record={record} />
      </div>
    </div>
  );
}

function Metrics({ record }: { record: FlightRecord }) {
  const t = useTranslations("history.overviewTab");
  const fmt = useUnitFormat();
  return (
    <div className="grid grid-cols-2 gap-2 @min-[480px]:grid-cols-3 @min-[780px]:grid-cols-6">
      <Stat label={t("duration")} value={formatDuration(record.duration)} />
      <MeasureStat label={t("distance")} parts={fmt.parts("distance", record.distance)} />
      <MeasureStat label={t("maxAltitude")} parts={fmt.parts("altitude", record.maxAlt)} />
      <MeasureStat label={t("maxSpeed")} parts={fmt.parts("speed", record.maxSpeed)} />
      <MeasureStat label={t("avgSpeed")} parts={fmt.parts("speed", record.avgSpeed)} />
      <Stat label={t("batteryUsed")} value={record.batteryUsed} unit="%" />
    </div>
  );
}

function MeasureStat({ label, parts }: { label: string; parts: { value?: string; unit?: string } }) {
  return <Stat label={label} value={parts.value} unit={parts.unit} />;
}

function FlightInfo({ record }: { record: FlightRecord }) {
  const t = useTranslations("history.overviewTab");
  const locale = useLocale();
  const start = record.startTime ?? record.date;
  const coord = (lat?: number, lon?: number) =>
    lat === undefined || lon === undefined ? undefined : formatCoord(lat, lon, 5, locale);
  return (
    <Card title={t("flightInfo")}>
      <StatRow text label={t("drone")} value={record.droneName} />
      {record.customName && <StatRow text label={t("name")} value={record.customName} />}
      <StatRow label={t("date")} value={formatDate(start)} />
      <StatRow
        label={t("time")}
        value={record.endTime !== start ? `${formatTime(start)} – ${formatTime(record.endTime)}` : formatTime(start)}
      />
      <StatRow label={t("takeoff")} value={coord(record.takeoffLat, record.takeoffLon)} hint={record.takeoffPlaceName} />
      <StatRow label={t("landing")} value={coord(record.landingLat, record.landingLon)} hint={record.landingPlaceName} />
      <StatRow label={t("waypoints")} value={record.waypointCount} />
      {record.batteryStartV !== undefined && record.batteryEndV !== undefined && (
        <StatRow
          label={t("packVoltage")}
          value={`${formatDecimal(record.batteryStartV, 2, locale)} → ${formatDecimal(record.batteryEndV, 2, locale)} V`}
        />
      )}
    </Card>
  );
}

function OptionalCards({ record }: { record: FlightRecord }) {
  const t = useTranslations("history.overviewTab");
  const cards: ReactNode[] = [];
  if (record.adherence) {
    cards.push(
      <Card key="adherence" title={t("missionAdherence")}>
        <AdherenceCard adherence={record.adherence} missionName={record.missionName} />
      </Card>,
    );
  }
  if (record.geofenceBreaches?.length) {
    cards.push(
      <Card key="geofence" title={t("geofence")}>
        <GeofenceCard breaches={record.geofenceBreaches} />
      </Card>,
    );
  }
  if (record.phases?.length) {
    cards.push(
      <Card key="phases" title={t("phases")}>
        <PhasesCard phases={record.phases} />
      </Card>,
    );
  }
  if (record.sunMoon || record.weatherSnapshot || record.windEstimate) {
    cards.push(
      <Card key="conditions" title={t("conditions")}>
        <ConditionsCard sunMoon={record.sunMoon} weather={record.weatherSnapshot} />
        {record.windEstimate && <WindCard wind={record.windEstimate} hasMetar={!!record.weatherSnapshot} />}
      </Card>,
    );
  }
  if (record.preflight) {
    cards.push(
      <Card key="preflight" title={t("preFlight")}>
        <PreflightCard preflight={record.preflight} />
      </Card>,
    );
  }
  return cards;
}
