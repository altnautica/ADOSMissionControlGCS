"use client";

/**
 * @module RcInputCard
 * @description The receiver's channel positions and signal. A bar shows only a
 * fresh or recently stale sample: the ring keeps its last frame when the link
 * dies, and a frozen stick is worse than none.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Gamepad2, ChevronDown, ChevronUp } from "lucide-react";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useTelemetryFreshness } from "@/hooks/use-telemetry-freshness";
import { useRingStamp } from "@/hooks/use-telemetry-latest";
import { Card } from "@/components/ui/card";
import { NO_VALUE, StatRow } from "@/components/ui/stat";

const CHANNEL_COUNT = 8;
const DEFAULT_VISIBLE = 4;
const PWM_MIN = 1000;
const PWM_RANGE = 1000;
/** RC_CHANNELS.rssi is 0..254 in receiver-defined units; 255 means unknown. */
const RC_RSSI_UNKNOWN = 255;
const RC_RSSI_MAX = 254;

export function RcInputCard() {
  const t = useTranslations("command.rcInputCard");
  useRingStamp("rc");
  const rc = useTelemetryStore((s) => s.rc);
  const level = useTelemetryFreshness().getFreshness("rc");
  const stale = level === "stale";
  const latest = level === "fresh" || stale ? rc.latest() : undefined;
  const [expanded, setExpanded] = useState(false);

  const channels = latest?.channels ?? [];
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <Card
      title={t("rcInput")}
      icon={Gamepad2}
      state={stale ? "stale" : "ready"}
      trailing={
        !latest && (
          <span className="text-2xs text-text-tertiary">{level === "lost" ? t("signalLost") : t("waiting")}</span>
        )
      }
      bodyClassName="gap-2"
    >
      <div className="space-y-1.5">
        {Array.from({ length: expanded ? CHANNEL_COUNT : DEFAULT_VISIBLE }, (_, i) => {
          const pwm = channels[i];
          const known = pwm !== undefined && pwm > 0;
          const fraction = known ? Math.max(0, Math.min(1, (pwm - PWM_MIN) / PWM_RANGE)) : 0;
          return (
            <div key={i} className="flex items-center gap-2 font-mono text-2xs text-text-tertiary tabular-nums">
              <span className="w-3 shrink-0 text-right">{i + 1}</span>
              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-bg-tertiary">
                <div
                  className="absolute inset-0 origin-left bg-accent-primary"
                  style={{ transform: `scaleX(${fraction})` }}
                />
                {/* 1500, the stick centre */}
                <div className="absolute inset-y-0 left-1/2 w-px bg-text-tertiary/60" />
              </div>
              <span className="w-8 shrink-0 text-right">{known ? pwm : NO_VALUE}</span>
            </div>
          );
        })}
      </div>
      <StatRow
        className="mt-auto"
        label="RSSI"
        value={latest && latest.rssi !== RC_RSSI_UNKNOWN ? `${latest.rssi}/${RC_RSSI_MAX}` : null}
      />
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex items-center gap-1 self-start rounded-sm text-2xs text-text-tertiary transition-colors duration-press hover:text-text-secondary focus-ring"
      >
        <Chevron size={12} aria-hidden />
        {expanded ? t("showLess") : t("showAll", { count: CHANNEL_COUNT })}
      </button>
    </Card>
  );
}
