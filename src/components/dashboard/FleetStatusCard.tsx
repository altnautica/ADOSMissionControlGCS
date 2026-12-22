"use client";

import { useTranslations } from "next-intl";
import { fleetSummaryEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { selectFleetSummary } from "@/stores/node-registry/fleet-summary";
import { useBatteryThresholds } from "@/lib/battery-bands";
import { Card } from "@/components/ui/card";
import type { StatusLevel } from "@/lib/status-level";
import { StatRow } from "@/components/ui/stat";
import { StatusDot } from "@/components/ui/status-dot";
import type { DroneStatus } from "@/lib/types";
import { CardHeadline } from "./CardHeadline";

const statusDotMap: Record<DroneStatus, StatusLevel> = {
  online: "good",
  in_mission: "good",
  idle: "idle",
  returning: "warning",
  maintenance: "critical",
  offline: "offline",
};

export function FleetStatusCard() {
  const tq = useTranslations("dashboard.fleetStatusCard");
  const t = useTranslations("dashboard");
  const drones = useFleetDrones(selectFleet, fleetSummaryEqual);

  const statusLabels: Record<DroneStatus, string> = {
    online: t("fleetStatus.statuses.online"),
    in_mission: t("fleetStatus.statuses.inMission"),
    idle: t("fleetStatus.statuses.idle"),
    returning: t("fleetStatus.statuses.returning"),
    maintenance: t("fleetStatus.statuses.maintenance"),
    offline: t("fleetStatus.statuses.offline"),
  };

  const {
    statusCounts: counts,
    gpsDeniedCount,
    linkLost,
    total,
  } = selectFleetSummary(drones, useBatteryThresholds());
  const statuses: DroneStatus[] = ["in_mission", "online", "idle", "returning", "maintenance", "offline"];

  return (
    <Card
      title={t("fleetStatus.title")}
      trailing={<CardHeadline value={total} label={t("fleetStatus.totalDrones")} />}
    >
      {statuses.map(
        (status) =>
          (counts[status] ?? 0) > 0 && (
            <StatRow
              key={status}
              label={<StatusLabel level={statusDotMap[status]} text={statusLabels[status]} />}
              value={counts[status]}
            />
          ),
      )}
      {/* Counted under their node's liveness above, but their flight controller
          went silent: no arm or mission state stands behind them. */}
      {linkLost.length > 0 && (
        <StatRow label={<StatusLabel level="critical" text={tq("fcLinkLost")} />} value={linkLost.length} tone="error" />
      )}
      {gpsDeniedCount > 0 && (
        <StatRow label={<StatusLabel level="warning" text={tq("gpsDenied")} />} value={gpsDeniedCount} />
      )}
    </Card>
  );
}

function StatusLabel({ level, text }: { level: StatusLevel; text: string }) {
  return (
    <span className="flex items-center gap-2">
      <StatusDot status={level} size="xs" label={text} />
      <span>{text}</span>
    </span>
  );
}
