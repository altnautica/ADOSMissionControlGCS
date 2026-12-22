"use client";

/**
 * @module diagnostics/PerformancePanel
 * @description How much work the link gives this app: messages decoded and the
 * time each one takes.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Stat, toneAbove } from "@/components/ui/stat";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";

export function PerformancePanel() {
  const t = useTranslations("fcLive");
  const metrics = useDiagnosticsStore((s) => s.performanceMetrics);
  const update = useDiagnosticsStore((s) => s.updatePerformanceMetrics);
  useEffect(() => {
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [update]);

  // Nothing measured yet is not a measurement of zero.
  const read = (v: number) => (metrics.lastUpdated > 0 ? v : null);
  const decoded = read(metrics.parseRateHz);
  const frame = read(metrics.frameProcessingTimeMs);
  const callback = read(metrics.avgCallbackLatencyMs);
  return (
    <div className="grid gap-3 @min-[700px]:grid-cols-3">
      <Stat label={t("decoded")} value={decoded?.toFixed(1)} unit="Hz" help={t("decodedHelp")} />
      <Stat label={t("frameTime")} value={frame?.toFixed(2)} unit="ms" help={t("frameTimeHelp")} tone={toneAbove(frame, { warn: 0.5, crit: 2 })} />
      <Stat label={t("callbackTime")} value={callback?.toFixed(2)} unit="ms" help={t("callbackTimeHelp")} tone={toneAbove(callback, { warn: 1, crit: 5 })} />
    </div>
  );
}
