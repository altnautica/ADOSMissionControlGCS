"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { cn } from "@/lib/utils";
import type { VibrationData } from "@/lib/types";

const THRESHOLD_WARNING = 30; // m/s/s
const THRESHOLD_CRITICAL = 60; // m/s/s
const MAX_DISPLAY = 90; // m/s/s
/** Drawing units; the chart stretches to its card. */
const SPARKLINE_W = 300;
const SPARKLINE_H = 48;

interface Axis {
  label: string;
  key: "vibrationX" | "vibrationY" | "vibrationZ";
  stroke: string;
}

const AXES: Axis[] = [
  { label: "X", key: "vibrationX", stroke: "stroke-accent-primary" },
  { label: "Y", key: "vibrationY", stroke: "stroke-status-success" },
  { label: "Z", key: "vibrationZ", stroke: "stroke-text-primary" },
];

function getColor(value: number): string {
  if (value < THRESHOLD_WARNING) return "bg-status-success";
  if (value < THRESHOLD_CRITICAL) return "bg-status-warning";
  return "bg-status-error";
}

function buildSparklinePoints(samples: VibrationData[], key: keyof Pick<VibrationData, "vibrationX" | "vibrationY" | "vibrationZ">): string {
  if (samples.length < 2) return "";
  const max = MAX_DISPLAY;
  const step = SPARKLINE_W / (samples.length - 1);
  return samples
    .map((s, i) => {
      const x = i * step;
      const y = SPARKLINE_H - Math.min(s[key] / max, 1) * SPARKLINE_H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/**
 * XYZ vibration gauges with warning/critical threshold lines
 * and a 30-minute sparkline history. Only a fresh sample is drawn: vibration
 * that stopped arriving reads as no data, never as its last level.
 */
export function VibrationGauges({ className }: { className?: string }) {
  const t = useTranslations("indicators.vibrationGauges");
  const vibration = useTelemetryStore((s) => s.vibration);
  // Keyed on the newest VIBRATION sample, which arrives at 1-2 Hz, not on the
  // store-wide version that bumps for every telemetry channel.
  const newestAt = useTelemetryStore((s) => s.vibration.latest()?.timestamp ?? 0);
  const latest = useFreshTelemetry("vibration");

  const sparklines = useMemo(() => {
    const samples = vibration.toArray();
    if (samples.length < 2) return null;
    return {
      x: buildSparklinePoints(samples, "vibrationX"),
      y: buildSparklinePoints(samples, "vibrationY"),
      z: buildSparklinePoints(samples, "vibrationZ"),
    };
    // newestAt is the change signal for the mutable ring buffer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vibration, newestAt]);

  if (!latest) {
    const heard = vibration.latest() !== undefined;
    return (
      <div
        className={cn("text-xs", heard ? "text-status-error" : "text-text-tertiary", className)}
        data-telemetry-stale={heard || undefined}
      >
        {heard ? t("noCurrentData") : t("noData")}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {AXES.map(({ label, key }) => {
        const value = latest[key];
        return (
          <div
            key={key}
            title={t("axisTooltip", { axis: label, value: value.toFixed(1), warn: THRESHOLD_WARNING, crit: THRESHOLD_CRITICAL })}
            className="flex items-center gap-3 text-xs"
          >
            <span className="w-3 text-text-secondary">{label}</span>
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-bg-tertiary">
              <span
                className={cn("block h-full origin-left rounded-full", getColor(value))}
                style={{ transform: `scaleX(${Math.min(value / MAX_DISPLAY, 1)})` }}
              />
              <span className="absolute inset-y-0 w-px bg-status-warning" style={{ left: `${(THRESHOLD_WARNING / MAX_DISPLAY) * 100}%` }} />
              <span className="absolute inset-y-0 w-px bg-status-error" style={{ left: `${(THRESHOLD_CRITICAL / MAX_DISPLAY) * 100}%` }} />
            </span>
            <span className="w-18 text-right font-mono tabular-nums whitespace-nowrap text-text-primary">{value.toFixed(1)} <span className="text-2xs text-text-tertiary">m/s²</span></span>
          </div>
        );
      })}

      {sparklines && (
        <div className="mt-1">
          <p className="mb-1 flex justify-between text-2xs text-text-tertiary">
            {t("trend")}
            <span className="flex gap-3">
              {AXES.map(({ label, stroke }) => (
                <span key={label} className="flex items-center gap-1">
                  <svg width={12} height={4} aria-hidden><path d="M0 2h12" className={stroke} strokeWidth={2} /></svg>
                  {label}
                </span>
              ))}
            </span>
          </p>
          <svg viewBox={`0 0 ${SPARKLINE_W} ${SPARKLINE_H}`} preserveAspectRatio="none" className="h-12 w-full rounded-md bg-bg-tertiary/50" aria-hidden>
            <path
              d={`M0 ${SPARKLINE_H - (THRESHOLD_WARNING / MAX_DISPLAY) * SPARKLINE_H}H${SPARKLINE_W}`}
              className="stroke-status-warning/60"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            {AXES.map(({ key, stroke }) => (
              <polyline
                key={key}
                points={sparklines[key.replace("vibration", "").toLowerCase() as "x" | "y" | "z"]}
                className={cn("fill-none", stroke)}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
      )}

      <p className="text-xs text-text-tertiary">
        {t("clip", { c0: latest.clipping0, c1: latest.clipping1, c2: latest.clipping2 })}
      </p>
    </div>
  );
}
