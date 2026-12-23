"use client";

/**
 * @module WifiPowersaveCard
 * @description Per-interface WiFi power-save state. Power-save adds receive
 * latency on a link that must stay responsive, so the agent holds it off and
 * re-asserts it whenever the driver turns it back on; the card shows the state,
 * how often that was needed and the signal. Read-only, and absent on a node
 * with no managed WiFi interface.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { formatDate, formatTime } from "@/lib/utils";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";

/** Signal steps in dBm; closer to zero is stronger. */
function signalTone(dbm: number | null | undefined): StatTone {
  if (dbm == null || dbm >= -60) return "default";
  return dbm >= -75 ? "warning" : "error";
}

export function WifiPowersaveCard({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("hardware.wifiPowersaveCard");
  const interfaces = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId)?.wifiPowersave)?.interfaces ?? [];
  if (interfaces.length === 0) return null;
  return (
    <Card className="@container" title={t("wifiPowerSave")} help={t("help")} bodyClassName="gap-3">
      {interfaces.map((i, idx) => {
        const off = i.powersaveOn === false;
        return (
          <div key={i.iface || idx} className="rounded-md bg-bg-tertiary/50 px-2.5 py-2">
            <StatRow
              text
              label={<span className="font-mono text-text-primary">{i.iface || t("interface")}</span>}
              value={off ? t("off") : t("on")}
              tone={off ? "default" : "warning"}
              hint={off ? undefined : t("onHint")}
            />
            <div className="grid gap-x-6 @min-[480px]:grid-cols-2">
              <StatRow label={t("reAsserts")} value={i.reasserts} />
              <StatRow label={t("signal")} value={i.signalDbm} unit="dBm" tone={signalTone(i.signalDbm)} />
              {i.linkState && <StatRow text label={t("link")} value={i.linkState} />}
              {i.lastReassert && (
                <StatRow label={t("lastReAssert")} value={`${formatDate(i.lastReassert)} ${formatTime(i.lastReassert)}`} />
              )}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
