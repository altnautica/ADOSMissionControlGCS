"use client";

/**
 * @module home/ParametersCard
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { useFcHeartbeatFresh } from "@/components/dashboard/node-detail/node-brand";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useClockTick } from "@/lib/agent/freshness";
import { useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";

/** How many parameters this browser holds, and the way to the full table. */
export function ParametersCard({ droneId, isConnected }: { droneId: string; isConnected: boolean }) {
  const t = useTranslations("nodeConsole.params");
  // An open session whose flight controller has gone silent holds only a stale
  // cache; the count reads as current only on a fresh heartbeat.
  const live = useFcHeartbeatFresh(isConnected);
  const protocol = useDroneManager((s) => s.drones.get(droneId)?.protocol);
  const setPendingDetailTab = useUiStore((s) => s.setPendingDetailTab);
  // The cache fills outside React; the shared 1 Hz clock re-reads it.
  useClockTick();
  const count = live ? protocol?.getCachedParameterNames?.().length : undefined;
  return (
    <Card title={t("label")}>
      <StatRow label={t("loaded")} value={count} />
      <button
        type="button"
        onClick={() => setPendingDetailTab("parameters")}
        className="mt-auto flex items-center gap-1 self-start rounded-sm pt-2 text-xs text-accent-primary hover:underline focus-ring"
      >
        {t("open")}
        <ArrowRight size={12} aria-hidden />
      </button>
    </Card>
  );
}
