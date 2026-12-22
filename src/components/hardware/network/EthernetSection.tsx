"use client";

/**
 * @module EthernetSection
 * @description Ethernet status card. Read-only stat dl + a Configure button
 * that opens the EthernetConfigModal at the parent level. Configure is always
 * offered on a ground station: the IPv4 profile is a setting of the box, not
 * of a cable being plugged in. A reading the agent did not make shows "—".
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import type { EthernetStatus, EthernetConfig } from "@/lib/api/ground-station/types";

interface Props {
  /** `undefined` until the network snapshot loads; `null` when the board has
   * no wired port. */
  ethernet: EthernetStatus | null | undefined;
  ethernetConfig: EthernetConfig | null;
  onConfigure: () => void;
}

export function EthernetSection({ ethernet, ethernetConfig, onConfigure }: Props) {
  const t = useTranslations("hardware.ethernet");
  const link = ethernet?.link ?? null;
  const mode = ethernetConfig?.mode ?? null;
  return (
    <Card
      className="@container"
      title={t("title")}
      state={ethernet === null ? "empty" : "ready"}
      emptyText={t("noPort")}
      trailing={
        <Button variant="secondary" size="sm" onClick={onConfigure}>
          {t("configure")}
        </Button>
      }
    >
        <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
          <StatRow
            label={t("link")}
            text
            value={link === null ? null : link ? t("up") : t("down")}
          />
          <StatRow
            label={t("speed")}
            value={ethernet?.speed_mbps != null ? t("speedValue", { speed: ethernet.speed_mbps }) : null}
          />
          <StatRow label={t("interface")} value={ethernet?.iface} />
          <StatRow label={t("ip")} value={ethernet?.ip} />
          <StatRow label={t("gateway")} value={ethernet?.gateway} />
          <StatRow label={t("mode")} value={mode && t(mode)} />
        </div>
    </Card>
  );
}
