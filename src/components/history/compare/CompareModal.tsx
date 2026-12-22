"use client";

/**
 * Compare two to five flights: paths on one map and a stats table on the
 * left, the recorded traces on the right. Two flights also get a difference
 * column. A value a flight did not measure is a dash and a gap, never zero.
 * Triggered from {@link HistoryBulkActions}.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { buildSeries, downsampleSeries, EMPTY_SERIES, type SeriesData } from "@/lib/flight-analysis/series-builder";
import { loadRecordingFrames } from "@/lib/telemetry-recorder";
import { CHART_GRID, CHART_TICK, CHART_TOOLTIP_STYLE, SERIES_COLORS } from "@/lib/theme/chart-palette";
import { measure } from "@/lib/units/format";
import { formatDuration } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";
import type { FlightRecord } from "@/lib/types";

const CompareMapInner = dynamic(() => import("./CompareMapInner"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-md bg-bg-tertiary" />,
});

/** A, B, C… as shown in the legend, the table and the charts. */
function letter(index: number): string {
  return String.fromCharCode(65 + index);
}

interface CompareModalProps {
  records: FlightRecord[];
  onClose: () => void;
}

export function CompareModal({ records, onClose }: CompareModalProps) {
  const t = useTranslations("history.compareModal");
  return (
    <Modal open onClose={onClose} title={t("compareFlights")} size="xl">
      <div className="@container h-full overflow-y-auto">
        <div className="grid grid-cols-1 items-start gap-3 @min-[900px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="h-80 w-full overflow-hidden rounded-md">
              <CompareMapInner records={records} />
            </div>
            <StatsTable records={records} />
          </div>
          <CompareCharts records={records} />
        </div>
      </div>
    </Modal>
  );
}

// ── Stats table ───────────────────────────────────────────────

interface Metric {
  key: "duration" | "distance" | "maxAlt" | "maxSpeed" | "avgSpeed" | "batteryUsed" | "waypoints";
  /** Undefined when the flight did not measure this value. */
  get: (r: FlightRecord) => number | undefined;
  /** Formats a non-negative value. */
  format: (v: number) => string;
}

function StatsTable({ records }: { records: FlightRecord[] }) {
  const t = useTranslations("history.compareModal");
  const fmt = useUnitFormat();
  const metrics: Metric[] = [
    { key: "duration", get: (r) => r.duration, format: (v) => formatDuration(Math.round(v)) },
    { key: "distance", get: (r) => r.distance, format: fmt.distance },
    { key: "maxAlt", get: (r) => r.maxAlt, format: fmt.altitude },
    { key: "maxSpeed", get: (r) => r.maxSpeed, format: fmt.speed },
    { key: "avgSpeed", get: (r) => r.avgSpeed, format: fmt.speed },
    { key: "batteryUsed", get: (r) => r.batteryUsed, format: (v) => `${v.toFixed(0)}%` },
    { key: "waypoints", get: (r) => r.waypointCount, format: String },
  ];
  const pair = records.length === 2;

  return (
    <Card title={t("stats")} className="h-auto">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border-default align-bottom text-text-secondary">
              <th scope="col" className="py-1.5 pr-2 text-left font-medium">{t("metric")}</th>
              {records.map((r, i) => (
                <th key={r.id} scope="col" className="max-w-40 px-2 py-1.5 text-right font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ backgroundColor: SERIES_COLORS[i] }} />
                    {letter(i)}
                  </span>
                  <span className="block truncate text-text-primary" title={r.takeoffPlaceName}>
                    {r.customName ?? r.droneName}
                  </span>
                </th>
              ))}
              {pair && <th scope="col" className="py-1.5 pl-2 text-right font-medium">{t("difference")}</th>}
            </tr>
          </thead>
          <tbody>
            {metrics.map(({ key, get, format }) => {
              const values = records.map(get);
              return (
                <tr key={key} className="border-b border-border-default last:border-0">
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal text-text-secondary">{t(key)}</th>
                  {values.map((v, i) => (
                    <td key={records[i].id} className="px-2 py-1.5 text-right font-mono text-text-primary tabular-nums">
                      {v === undefined ? "—" : format(v)}
                    </td>
                  ))}
                  {pair && (
                    <td className="py-1.5 pl-2 text-right font-mono text-text-secondary tabular-nums">
                      {formatDifference(values[0], values[1], format)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/**
 * B minus A. The magnitude is formatted and the sign put in front, so a
 * formatter that splits a value into parts (duration) never sees a negative.
 */
function formatDifference(a: number | undefined, b: number | undefined, format: (v: number) => string): string {
  if (a === undefined || b === undefined) return "—";
  const delta = b - a;
  return `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${format(Math.abs(delta))}`;
}

// ── Charts ────────────────────────────────────────────────────

/** One sample; `v` is undefined where the flight did not report the value. */
interface Sample {
  t: number;
  v: number | undefined;
}

function CompareCharts({ records }: { records: FlightRecord[] }) {
  const t = useTranslations("history.compareModal");
  const units = useSettingsStore((s) => s.units);
  /** `series` is null when a recording could not be read. */
  const [loaded, setLoaded] = useState<{ ids: string; series: SeriesData[] | null } | null>(null);
  const ids = records.map((r) => r.recordingId ?? "").join(",");

  useEffect(() => {
    let cancelled = false;
    const loadOne = async (id: string): Promise<SeriesData> =>
      id ? buildSeries(await loadRecordingFrames(id)) : EMPTY_SERIES;
    Promise.all(ids.split(",").map(loadOne)).then(
      (series) => {
        if (!cancelled) setLoaded({ ids, series });
      },
      () => {
        if (!cancelled) setLoaded({ ids, series: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ids]);

  const series = loaded?.ids === ids ? loaded.series : null;
  const panels = useMemo(() => {
    if (!series) return [];
    return [
      {
        title: t("altitude", { unit: measure("altitude", 0, units).unit }),
        data: series.map((s) => s.altitude.map((p): Sample => ({ t: p.t, v: measure("altitude", p.alt, units).value }))),
      },
      {
        title: t("groundSpeed", { unit: measure("speed", 0, units).unit }),
        data: series.map((s) =>
          s.speed.map((p): Sample => ({ t: p.t, v: p.gs === undefined ? undefined : measure("speed", p.gs, units).value })),
        ),
      },
      {
        title: t("batteryRemaining"),
        data: series.map((s) => s.battery.map((p): Sample => ({ t: p.t, v: p.pct }))),
      },
      {
        title: t("vibrationXMS"),
        data: series.map((s) => s.vibration.map((p): Sample => ({ t: p.t, v: p.vx }))),
      },
    ].filter((panel) => panel.data.some((samples) => samples.some((p) => p.v !== undefined)));
  }, [series, units, t]);

  if (loaded?.ids === ids && !loaded.series) {
    return <Card title={t("charts")} state="empty" emptyText={t("loadFailed")} className="h-80" />;
  }
  if (!series) return <Card title={t("charts")} state="loading" className="h-80" />;
  if (panels.length === 0) return <Card title={t("charts")} state="empty" emptyText={t("noRecordings")} className="h-80" />;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {panels.map((panel) => <ComparePanel key={panel.title} {...panel} />)}
    </div>
  );
}

const AXIS_TICK = { fill: CHART_TICK, fontSize: 11 };

function ComparePanel({ title, data }: { title: string; data: Sample[][] }) {
  const plotted = useMemo(() => data.map((samples) => downsampleSeries(samples, ["v"])), [data]);
  return (
    <Card title={title} className="h-auto">
      <div className="h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={["dataMin", "dataMax"]}
              allowDuplicatedCategory={false}
              height={22}
              tick={AXIS_TICK}
              tickFormatter={(s) => `${Math.round(s)}s`}
            />
            <YAxis tick={AXIS_TICK} width={36} />
            <Tooltip
              contentStyle={CHART_TOOLTIP_STYLE}
              labelFormatter={(s) => `t=${Number(s).toFixed(1)}s`}
              formatter={(v) => (typeof v === "number" ? v.toFixed(1) : v)}
            />
            {plotted.map((samples, i) => (
              <Line
                key={i}
                data={samples}
                type="monotone"
                dataKey="v"
                stroke={SERIES_COLORS[i]}
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
                name={letter(i)}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
