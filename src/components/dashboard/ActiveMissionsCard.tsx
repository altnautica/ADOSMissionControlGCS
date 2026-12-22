"use client";

import { useTranslations } from "next-intl";
import { fleetSummaryEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { selectFleetSummary } from "@/stores/node-registry/fleet-summary";
import { useBatteryThresholds } from "@/lib/battery-bands";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { CardHeadline } from "./CardHeadline";

export function ActiveMissionsCard() {
  const t = useTranslations("dashboard");
  const drones = useFleetDrones(selectFleet, fleetSummaryEqual);
  // An FC that stopped talking is not known to be in a mission, but it is not
  // known to be down either: it is listed as link lost rather than dropped.
  const { inFlight, linkLost } = selectFleetSummary(drones, useBatteryThresholds());

  const empty = inFlight.length === 0 && linkLost.length === 0;
  return (
    <Card
      title={t("activeMissions.title")}
      trailing={<CardHeadline value={inFlight.length} label={t("activeMissions.inFlight")} />}
      state={empty ? "empty" : "ready"}
      emptyText={t("activeMissions.noActiveMissions")}
    >
      {/* The list scrolls: a long one must not stretch the cards beside it. */}
      <div className="min-h-24 flex-1 basis-0 overflow-y-auto">
        {linkLost.map((d) => (
          <StatRow key={d.id} text label={d.name} value={t("activeMissions.linkLost")} tone="error" />
        ))}
        {inFlight.map((d) => (
          <StatRow key={d.id} label={d.name} value={d.flightMode} />
        ))}
      </div>
    </Card>
  );
}
