"use client";

/**
 * @module home/OutputBars
 * @description What the flight controller is driving its outputs with, as live
 * bars over the common 1000-2000 µs range.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { liveOutputs } from "@/components/fc/visuals/live";
import { Card } from "@/components/ui/card";
import { useClockTick } from "@/lib/agent/freshness";
import { useThrottledTelemetryVersion } from "@/hooks/use-throttled-telemetry-version";

const MIN_US = 1000;
const MAX_US = 2000;

export function OutputBars() {
  const t = useTranslations("nodeHome.outputs");
  useThrottledTelemetryVersion();
  useClockTick();
  // The first bank only: the numbers below count from its first output.
  // An output the controller does not drive reports 0.
  const driven = (liveOutputs(0)?.servos ?? []).map((us, i) => ({ us, n: i + 1 })).filter((o) => o.us > 0);
  return (
    <Card title={t("title")} state={driven.length === 0 ? "empty" : "ready"} emptyText={t("empty")}>
      <ul className="flex flex-col gap-1.5">
        {driven.map(({ us, n }) => (
          <li key={n} className="flex items-center gap-2 text-2xs">
            <span className="w-5 text-right font-mono text-text-tertiary">{n}</span>
            <span className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-bg-tertiary">
              <span
                className="absolute inset-0 origin-left rounded-full bg-accent-primary"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, (us - MIN_US) / (MAX_US - MIN_US)))})` }}
              />
            </span>
            <span className="w-10 text-right font-mono tabular-nums text-text-secondary">{us}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
