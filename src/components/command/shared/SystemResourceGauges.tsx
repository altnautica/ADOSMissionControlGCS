"use client";

/**
 * @module SystemResourceGauges
 * @description The host's load, memory, disk and temperature, with the recent
 * load and memory history under them. The card is on the page before the first
 * reading arrives, so nothing moves when it does.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Cpu, MemoryStick, HardDrive, Thermometer } from "lucide-react";
import type { SystemResources } from "@/lib/agent/types";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useFreshness } from "@/lib/agent/freshness";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { NO_VALUE, StatRow } from "@/components/ui/stat";
import { LoadHistory } from "./Sparkline";

/** "13.5 / 32.0 GB", with a dash for whichever side the node did not report. */
function capacityDetail(
  used: number | undefined,
  total: number | undefined,
  digits: number,
  unit: string,
): string {
  const fmt = (v: number | undefined) => (v != null ? v.toFixed(digits) : NO_VALUE);
  return `${fmt(used)} / ${fmt(total)} ${unit}`;
}

export function SystemResourceGauges() {
  const t = useTranslations("agent");
  const resources = useAgentSystemStore((s) => s.resources);
  const freshness = useFreshness();
  const stale = freshness.state !== "live" && freshness.state !== "unknown";
  return (
    <Card
      title={t("systemResources")}
      state={resources === null ? "loading" : stale ? "stale" : "ready"}
      bodyClassName="gap-3"
    >
      <div className="grid grid-cols-2 items-start gap-x-4 gap-y-3">
        <ResourceMeters resources={resources} stale={stale} />
      </div>
      <div className="grid flex-1 grid-cols-2 gap-2">
        <LoadHistory series="cpuHistory" stale={stale} />
        <LoadHistory series="memoryHistory" stale={stale} />
      </div>
    </Card>
  );
}

/** The meters on their own, for a card that shows them beside its own readings. */
export function ResourceMeters({ resources, stale }: { resources: SystemResources | null; stale: boolean }) {
  const t = useTranslations("agent");
  const temperature = resources?.temperature;
  return (
    <>
      <Meter icon={Cpu} label={t("cpu")} value={resources?.cpu_percent} digits={1} stale={stale} />
      <Meter
        icon={MemoryStick}
        label={t("memory")}
        value={resources?.memory_percent}
        digits={1}
        stale={stale}
        detail={capacityDetail(resources?.memory_used_mb, resources?.memory_total_mb, 0, "MB")}
      />
      <Meter
        icon={HardDrive}
        label={t("disk")}
        value={resources?.disk_percent}
        digits={1}
        stale={stale}
        detail={capacityDetail(resources?.disk_used_gb, resources?.disk_total_gb, 1, "GB")}
      />
      <StatRow
        icon={Thermometer}
        label={t("temperature")}
        value={temperature == null ? null : temperature.toFixed(1)}
        unit="°C"
        tone={temperature == null || temperature < 65 ? "default" : temperature < 80 ? "warning" : "error"}
        stale={stale}
      />
    </>
  );
}
