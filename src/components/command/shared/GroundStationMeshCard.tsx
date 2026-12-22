"use client";

/**
 * @module GroundStationMeshCard
 * @description The ground station's mesh role and the mesh's health.
 *
 * Role and mesh are separate reads with their own refresh stamps. A role that
 * was never read renders no role and no capability verdict, and a mesh health
 * that was never read renders every field unknown: an initial default is not
 * the node saying "unset", "not capable" or "down".
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { GsFreshnessBadge, useGsSliceFreshness } from "./gs-slice-freshness";

export function GroundStationMeshCard() {
  const t = useTranslations("groundStationOverview.mesh");
  const roleInfo = useGroundStationStore((s) => s.role.info);
  const roleFetchedAt = useGroundStationStore((s) => s.role.fetchedAt);
  const health = useGroundStationStore((s) => s.mesh.health);
  const meshFetchedAt = useGroundStationStore((s) => s.mesh.fetchedAt);
  const roleFreshness = useGsSliceFreshness(roleFetchedAt);
  const meshFreshness = useGsSliceFreshness(meshFetchedAt);

  const role = roleFreshness === "unread" ? null : roleInfo;
  // Mesh fields are a reading only once the mesh itself has been read and the
  // node returned a health block.
  const mesh = meshFreshness === "unread" ? null : health;
  // The card's badge reports the least-current of the two reads it shows.
  const freshness =
    roleFreshness === "unread" || meshFreshness === "unread"
      ? "unread"
      : roleFreshness === "stale" || meshFreshness === "stale"
        ? "stale"
        : "fresh";
  const stale = freshness === "stale";

  return (
    <Card title={t("title")} trailing={<GsFreshnessBadge freshness={freshness} />}>
      <StatRow text label={t("roleLabel")} value={role && t(`role.${role.current ?? "unset"}`)} stale={stale} />
      {role?.mesh_capable === false ? (
        <p className="py-1 text-xs text-text-tertiary">{t("notCapable")}</p>
      ) : (
        <>
          <StatRow text label={t("status")} value={mesh && (mesh.up ? t("up") : t("down"))} stale={stale} />
          <StatRow label={t("peers")} value={mesh?.peer_count} stale={stale} />
          <StatRow
            text
            label={t("partition")}
            value={mesh && (mesh.partition ? t("partitioned") : t("connected"))}
            tone={mesh?.partition ? "warning" : "default"}
            stale={stale}
          />
          {mesh?.mesh_id && <StatRow label={t("meshId")} value={mesh.mesh_id} stale={stale} />}
        </>
      )}
    </Card>
  );
}
