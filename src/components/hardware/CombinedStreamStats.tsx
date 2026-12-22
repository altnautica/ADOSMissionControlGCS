"use client";

/**
 * @module CombinedStreamStats
 * @description Receiver-side output of the combined stream: fragments left
 * after dedup, fragments FEC repaired and the output bitrate.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { useGroundStationStore } from "@/stores/ground-station-store";

export function CombinedStreamStats() {
  const t = useTranslations("hardware.distributedRx");
  const combined = useGroundStationStore((s) => s.distributedRx.combined);
  return (
    <Card
      title={t("combinedTitle")}
      state={!combined ? "empty" : combined.stale ? "stale" : "ready"}
      emptyText={t("combinedEmpty")}
    >
      <div className="grid grid-cols-3 gap-2">
        <Stat surface="inset" label={t("fragmentsAfterDedup")} value={combined?.fragments_after_dedup?.toLocaleString()} />
        <Stat surface="inset" label={t("fecRepaired")} value={combined?.fec_repaired?.toLocaleString()} />
        <Stat surface="inset" label={t("outputBitrate")} value={combined?.output_kbps?.toLocaleString()} unit="kbps" />
      </div>
      {combined?.stale && <p className="mt-2 text-2xs text-status-warning">{t("staleSnapshot")}</p>}
    </Card>
  );
}
