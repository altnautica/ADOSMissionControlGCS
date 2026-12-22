"use client";

/**
 * @module command/nodes/ElrsModulesCard
 * @description One card per ExpressLRS transmitter module on a multi-module
 * node: id, role (pilot / autonomy), port, connection, link quality, RSSI per
 * antenna chain, SNR, TX power and RF mode. Unmeasured values read as a dash.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { RadioTower } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { reading } from "@/lib/reading";
import type { ElrsModule } from "@/lib/api/ground-station/types";

const KNOWN_ROLES: Record<string, true> = { pilot: true, autonomy: true };

export function ElrsModulesCard({ modules, stale }: { modules: readonly ElrsModule[]; stale: boolean }) {
  const t = useTranslations("rcElrsLink.modules");
  return (
    <Card
      className="@container"
      title={t("title")}
      icon={RadioTower}
      help={t("description")}
      state={stale ? "stale" : "ready"}
      bodyClassName="grid! gap-3 @min-[620px]:grid-cols-2"
    >
      {modules.map((m) => (
        <div key={m.id} role="group" aria-label={m.id} className="rounded-md bg-bg-tertiary/50 px-2.5 py-2">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="font-mono text-ui font-medium text-text-primary">{m.id}</span>
            <LinkChip>
              {m.role === null
                ? t("role.unknown")
                : Object.hasOwn(KNOWN_ROLES, m.role)
                  ? t(`role.${m.role}`)
                  : m.role}
            </LinkChip>
            <LinkChip tone={m.connected === true ? "success" : m.connected === false ? "error" : "muted"}>
              {m.connected === true
                ? t("connected")
                : m.connected === false
                  ? t("disconnected")
                  : t("connectionUnknown")}
            </LinkChip>
          </div>
          <StatRow label={t("port")} value={m.port} />
          <StatRow label={t("lq")} value={reading(m.lq, "%")} />
          {m.rssiDbm.length === 0 ? (
            <StatRow label={t("rssi")} value={null} />
          ) : (
            m.rssiDbm.map((v, i) => (
              <StatRow key={i} label={t("rssiChain", { chain: i + 1 })} value={reading(v, "dBm")} />
            ))
          )}
          <StatRow label={t("snr")} value={reading(m.snrDb, "dB")} />
          <StatRow label={t("txPower")} value={reading(m.txPowerMw, "mW")} />
          <StatRow label={t("rfMode")} value={m.rfMode} />
        </div>
      ))}
    </Card>
  );
}
