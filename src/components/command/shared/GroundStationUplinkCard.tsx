"use client";

/**
 * @module GroundStationUplinkCard
 * @description How the ground station reaches the internet: the active
 * interface, its health, the fallback order and the data cap when one is set.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { Card } from "@/components/ui/card";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { GsFreshnessBadge, useGsSliceFreshness } from "./gs-slice-freshness";

const HEALTH_TONE: Record<string, StatTone> = { degraded: "warning", down: "error" };

const DATA_CAP_TONE: Record<string, StatTone> = {
  warn_80: "warning",
  throttle_95: "warning",
  blocked_100: "error",
};

export function GroundStationUplinkCard() {
  const t = useTranslations("groundStationOverview.uplink");
  const uplink = useGroundStationStore((s) => s.uplink);
  // The slice's defaults (no active uplink, no health) are not a reading; until
  // the node has been read the card says so rather than reporting "None".
  const freshness = useGsSliceFreshness(uplink.fetchedAt);
  const unread = freshness === "unread";
  const stale = freshness === "stale";
  const cap = uplink.data_cap;

  return (
    <Card title={t("title")} trailing={<GsFreshnessBadge freshness={freshness} />}>
      <StatRow text label={t("active")} value={unread ? null : (uplink.active ?? t("none"))} stale={stale} />
      <StatRow
        text
        label={t("health")}
        value={unread || uplink.health === null ? null : t(`status.${uplink.health}`)}
        tone={uplink.health === null ? "muted" : (HEALTH_TONE[uplink.health] ?? "default")}
        stale={stale}
      />
      {uplink.priority.length > 0 && (
        <StatRow text label={t("priority")} value={uplink.priority.join(" → ")} stale={stale} />
      )}
      {cap && (
        <StatRow
          label={t("dataCap")}
          value={`${cap.percent.toFixed(0)}% (${cap.used_mb}/${cap.cap_mb} MB)`}
          tone={DATA_CAP_TONE[cap.state] ?? "default"}
          stale={stale}
        />
      )}
      {uplink.shareUplinkApplied === false && (
        <p role="alert" className="mt-1 text-2xs text-status-warning">
          {t("shareUplinkNotApplied")}:{" "}
          {uplink.shareUplinkAppliedReason ?? t("shareUplinkNotAppliedDefault")}
        </p>
      )}
    </Card>
  );
}
