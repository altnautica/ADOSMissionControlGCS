/**
 * @module FieldTilePacksCard
 * @description Read-only list of the vector tile packs the paired ground
 * station serves over the LAN, for Settings > Data. Shown only while a ground
 * station that advertises tile packs is reachable.
 * @license GPL-3.0-only
 */
"use client";

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { formatBytes } from "@/lib/tile-math";
import { useFieldTilePacks } from "@/hooks/use-field-tile-packs";

export function FieldTilePacksCard() {
  const t = useTranslations("offlineMapManager.fieldPacks");
  const source = useFieldTilePacks();
  if (!source) return null;

  return (
    <Card
      title={t("title")}
      help={t("help", { host: source.baseUrl })}
      state={source.packs.length === 0 ? "empty" : "ready"}
      emptyText={t("empty")}
    >
      <ul>
        {source.packs.map((pack) => (
          <li key={pack.name}>
            <StatRow
              label={pack.name}
              value={t("detail", { min: pack.minzoom, max: pack.maxzoom, size: formatBytes(pack.size_bytes) })}
              hint={pack.usable ? undefined : <span className="text-status-warning">{t("notVector", { type: pack.tile_type })}</span>}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
