"use client";

/**
 * @module MeshHealthCard
 * @description batman-adv health summary: mesh id, peer count, carrier,
 * partition indicator, selected gateway. Renders an empty state when mesh is down
 * or when the role is direct.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { cn } from "@/lib/utils";
import { useGroundStationStore } from "@/stores/ground-station-store";
import {
  GsFreshnessBadge,
  useGsSliceFreshness,
} from "@/components/command/shared/gs-slice-freshness";

export function MeshHealthCard() {
  const t = useTranslations("hardware.mesh");
  const health = useGroundStationStore((s) => s.mesh.health);
  const error = useGroundStationStore((s) => s.mesh.error);
  const fetchedAt = useGroundStationStore((s) => s.mesh.fetchedAt);
  // The gateway events stream updates this, so it is the gateway the table
  // shows too; the health snapshot's copy goes stale after a failover.
  const selectedGateway = useGroundStationStore((s) => s.mesh.selectedGateway);
  const freshness = useGsSliceFreshness(fetchedAt);

  // A failed load or an old snapshot is not a current reading: no verdict on
  // data the node is no longer confirming.
  const current = freshness === "fresh" && !error;

  return (
    <Card
      title={t("title")}
      state={health ? "ready" : "empty"}
      emptyText={t("notUp")}
      trailing={
        health && (
          <>
            <GsFreshnessBadge freshness={error && freshness === "fresh" ? "stale" : freshness} />
            <span className={cn("text-2xs", current && health.partition ? "text-status-error" : "text-text-secondary")}>
              {!current ? t("healthUnknown") : health.partition ? t("partitioned") : t("healthy")}
            </span>
          </>
        )
      }
    >
      {error && <p className="mb-1 text-xs text-status-error">{error}</p>}
      <StatRow label={t("meshId")} value={health?.mesh_id} stale={!current} />
      <StatRow label={t("peers")} value={health?.peer_count} stale={!current} />
      <StatRow
        label={t("carrier")}
        value={health?.carrier === "raw" ? t("carrierRaw") : health?.carrier}
        hint={health?.mesh_iface ?? undefined}
        stale={!current}
      />
      <StatRow label={t("selectedGateway")} value={selectedGateway ?? t("noGateway")} stale={!current} />
    </Card>
  );
}
