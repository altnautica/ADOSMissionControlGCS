"use client";

/**
 * @module ground-station/lora/LoraMeshtasticCard
 * @description Receive counters and the Meshtastic bridge state of the LoRa
 * lane.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Network, Radio } from "lucide-react";
import type { LoraStatus } from "@/lib/api/ground-station-api";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { CardPairs } from "../../CardPairs";

export function LoraMeshtasticCard({ status }: { status: LoraStatus }) {
  const t = useTranslations("groundStationLanes.lora");
  const mesh = status.meshtastic;
  return (
    <CardPairs>
      <Card title={t("rx.title")} icon={Radio}>
        <div>
          <StatRow label={t("rx.frames")} value={status.rx?.frames} />
          <StatRow
            label={t("rx.crc")}
            value={status.rx?.crc_errors}
            tone={status.rx && status.rx.crc_errors > 0 ? "warning" : "default"}
          />
        </div>
      </Card>
      <Card
        title={t("meshtastic.title")}
        icon={Network}
        trailing={
          !mesh?.enabled ? (
            <LinkChip tone="muted">{t("meshtastic.disabled")}</LinkChip>
          ) : mesh.connected ? (
            <LinkChip tone="success">{t("meshtastic.connected")}</LinkChip>
          ) : (
            <LinkChip tone="warning">{t("meshtastic.disconnected")}</LinkChip>
          )
        }
      >
        <div>
          <StatRow label={t("meshtastic.port")} value={mesh?.port} />
          <StatRow label={t("meshtastic.preset")} value={mesh?.region_preset} />
        </div>
      </Card>
    </CardPairs>
  );
}
