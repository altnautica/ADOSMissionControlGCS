"use client";

/**
 * @module system/MemoryPanel
 * @description Where the board's memory goes: used of total with swap, its
 * recent history, and the running services that hold most of it.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { MemoryStick } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { NO_VALUE } from "@/components/ui/stat";
import { useFreshness } from "@/lib/agent/freshness";
import type { ServiceInfo } from "@/lib/agent/types";
import { reading } from "@/lib/reading";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { LoadHistory } from "../shared/Sparkline";

/** The reported percentage, else one derived from used and total. Undefined
 * when the node sent neither, which reads as unknown rather than 0 %. */
function share(percent: number | undefined, used: number | undefined, total: number | undefined): number | undefined {
  if (percent != null && percent > 0) return percent;
  return total != null && used != null && total > 0 ? (used / total) * 100 : undefined;
}

const mb = (value: number | undefined) => reading(value) ?? NO_VALUE;

export function MemoryPanel() {
  const t = useTranslations("command.memoryPanel");
  const resources = useAgentSystemStore((s) => s.resources);
  const services = useAgentSystemStore((s) => s.services);
  const freshness = useFreshness();
  const stale = freshness.state !== "live" && freshness.state !== "unknown";

  if (!resources) return <Card title={t("memory")} icon={MemoryStick} state="loading" />;

  const cache = resources.memory_cache_mb;
  return (
    <Card title={t("memory")} icon={MemoryStick} bodyClassName="gap-3">
      <Meter
        label={t("system")}
        value={share(resources.memory_percent, resources.memory_used_mb, resources.memory_total_mb)}
        digits={1}
        detail={
          t("breakdown", {
            used: mb(resources.memory_used_mb),
            available: mb(resources.memory_available_mb),
            total: mb(resources.memory_total_mb),
          }) + (cache != null && cache > 0 ? ` · ${t("cache", { mb: cache.toFixed(0) })}` : "")
        }
        stale={stale}
      />
      {resources.swap_total_mb != null && resources.swap_total_mb > 0 && (
        <Meter
          label={t("swap")}
          value={share(resources.swap_percent, resources.swap_used_mb, resources.swap_total_mb)}
          digits={1}
          detail={`${mb(resources.swap_used_mb)} / ${mb(resources.swap_total_mb)} MB`}
          stale={stale}
        />
      )}
      <LoadHistory series="memoryHistory" stale={stale} />
      <PerService services={services} totalMb={resources.memory_total_mb} stale={stale} />
    </Card>
  );
}

function PerService({
  services,
  totalMb,
  stale,
}: {
  services: readonly ServiceInfo[];
  /** Undefined when the node reported no total, and then no share is shown. */
  totalMb: number | undefined;
  stale: boolean;
}) {
  const t = useTranslations("command.memoryPanel");
  const rows = useMemo(
    () =>
      services
        .flatMap((s) =>
          s.status === "running" && s.memory_mb != null && s.memory_mb > 0
            ? [{ name: s.name, memoryMb: s.memory_mb }]
            : [],
        )
        .sort((a, b) => b.memoryMb - a.memoryMb),
    [services],
  );
  if (rows.length === 0) return <p className="text-2xs text-text-tertiary">{t("needsAccounting")}</p>;
  // Bars are relative to the largest service, so the small ones stay visible.
  const largest = rows[0].memoryMb;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-2xs text-text-tertiary">{t("perService")}</span>
      {rows.map((row) => (
        <div key={row.name}>
          <div className="mb-1 flex items-center justify-between gap-2 font-mono text-2xs">
            <span className="truncate text-text-secondary">{row.name}</span>
            <span className="shrink-0 text-text-primary tabular-nums">
              {row.memoryMb.toFixed(0)} MB
              {totalMb != null && totalMb > 0 && (
                <span className="ml-1.5 text-text-tertiary">{((row.memoryMb / totalMb) * 100).toFixed(1)}%</span>
              )}
            </span>
          </div>
          <Meter bare badWhen="none" label={row.name} value={(row.memoryMb / largest) * 100} stale={stale} />
        </div>
      ))}
    </div>
  );
}
