"use client";

/**
 * Statistics Panel — min/max/mean/std/p1/p50/p99 per channel.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { TelemetryFrame } from "@/lib/telemetry-recorder";
import { useFieldNames } from "./use-field-names";

interface ChannelStats {
  channel: string;
  field: string;
  count: number;
  min: number;
  max: number;
  mean: number;
  std: number;
  p1: number;
  p50: number;
  p99: number;
}

/** Extract numeric values from a channel+field across all frames. */
function extractValues(
  frames: TelemetryFrame[],
  channel: string,
  field: string,
): number[] {
  const vals: number[] = [];
  for (const f of frames) {
    if (f.channel !== channel) continue;
    const d = f.data as Record<string, unknown>;
    const raw = field.startsWith("ch") && Array.isArray(d.channels)
      ? d.channels[parseInt(field.slice(2)) - 1]
      : d[field];
    if (typeof raw === "number" && isFinite(raw)) vals.push(raw);
  }
  return vals;
}

function percentile(sorted: number[], p: number): number {
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeStats(
  frames: TelemetryFrame[],
  channel: string,
  field: string,
): ChannelStats | null {
  const vals = extractValues(frames, channel, field);
  if (vals.length === 0) return null;

  const sorted = [...vals].sort((a, b) => a - b);
  const sum = vals.reduce((a, b) => a + b, 0);
  const mean = sum / vals.length;
  const variance = vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length;

  return {
    channel,
    field,
    count: vals.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    std: Math.sqrt(variance),
    p1: percentile(sorted, 1),
    p50: percentile(sorted, 50),
    p99: percentile(sorted, 99),
  };
}

const STAT_CHANNELS: { channel: string; fields: { key: string; unit?: string }[] }[] = [
  { channel: "position", fields: [
    { key: "relativeAlt", unit: "m" },
    { key: "groundSpeed", unit: "m/s" },
    { key: "climbRate", unit: "m/s" },
  ]},
  { channel: "attitude", fields: [
    { key: "roll", unit: "°" },
    { key: "pitch", unit: "°" },
    { key: "yaw", unit: "°" },
  ]},
  { channel: "battery", fields: [
    { key: "voltage", unit: "V" },
    { key: "current", unit: "A" },
    { key: "remaining", unit: "%" },
  ]},
  { channel: "gps", fields: [{ key: "satellites" }, { key: "hdop" }] },
  { channel: "vibration", fields: [
    { key: "vibrationX", unit: "m/s²" },
    { key: "vibrationY", unit: "m/s²" },
    { key: "vibrationZ", unit: "m/s²" },
  ]},
  { channel: "vfr", fields: [{ key: "throttle", unit: "%" }] },
  { channel: "ekf", fields: [{ key: "velocityVariance" }, { key: "posHorizVariance" }] },
];

interface StatisticsPanelProps {
  frames: TelemetryFrame[];
}

export function StatisticsPanel({ frames }: StatisticsPanelProps) {
  const tq = useTranslations("history.statisticsPanel");
  const names = useFieldNames();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const stats = useMemo(() => {
    const result: { group: string; stats: (ChannelStats & { unit?: string })[] }[] = [];
    for (const ch of STAT_CHANNELS) {
      const groupStats: (ChannelStats & { unit?: string })[] = [];
      for (const f of ch.fields) {
        const s = computeStats(frames, ch.channel, f.key);
        if (s) groupStats.push({ ...s, unit: f.unit });
      }
      if (groupStats.length > 0) result.push({ group: ch.channel, stats: groupStats });
    }
    return result;
  }, [frames]);

  if (stats.length === 0) {
    return (
      <Card title={tq("statistics")} padding={true}>
        <p className="text-2xs text-text-tertiary">{tq("noTelemetryData")}</p>
      </Card>
    );
  }

  const toggle = (group: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  return (
    <Card title={tq("statistics")} padding={true}>
      <div className="flex flex-col gap-1">
        {stats.map(({ group, stats: groupStats }) => {
          const open = expanded.has(group);
          return (
            <div key={group}>
              <button
                onClick={() => toggle(group)}
                className="flex items-center gap-1 text-2xs font-semibold text-text-secondary hover:text-text-primary w-full py-0.5"
              >
                {open ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                {names.channel(group)}
              </button>
              {open && (
                <div className="overflow-x-auto mt-0.5">
                  <table className="w-full text-2xs font-mono">
                    <thead>
                      <tr className="border-b border-border-default text-text-tertiary">
                        <th className="text-left py-0.5 px-1">{tq("field")}</th>
                        <th className="text-right py-0.5 px-1">N</th>
                        <th className="text-right py-0.5 px-1">{tq("min")}</th>
                        <th className="text-right py-0.5 px-1">P1</th>
                        <th className="text-right py-0.5 px-1">P50</th>
                        <th className="text-right py-0.5 px-1">{tq("mean")}</th>
                        <th className="text-right py-0.5 px-1">P99</th>
                        <th className="text-right py-0.5 px-1">{tq("max")}</th>
                        <th className="text-right py-0.5 px-1">{tq("std")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupStats.map((s) => (
                        <tr key={s.field} className="border-b border-border-default last:border-0">
                          <td className="py-0.5 px-1 text-text-secondary">
                            {names.field(s.channel, s.field)} {s.unit && <span className="text-text-tertiary">({s.unit})</span>}
                          </td>
                          <td className="text-right py-0.5 px-1 text-text-tertiary">{s.count}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.min)}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.p1)}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.p50)}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.mean)}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.p99)}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.max)}</td>
                          <td className="text-right py-0.5 px-1 tabular-nums">{fmt(s.std)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function fmt(v: number): string {
  if (Math.abs(v) >= 100) return v.toFixed(1);
  if (Math.abs(v) >= 1) return v.toFixed(2);
  return v.toFixed(3);
}
