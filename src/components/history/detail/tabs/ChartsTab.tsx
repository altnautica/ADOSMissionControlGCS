"use client";

/**
 * Charts tab — multi-series telemetry charts driven by recorded frames.
 *
 * Loads frames once via {@link loadRecordingFrames}, groups by channel into
 * typed series arrays, and renders the panels in as many columns as fit, all
 * sharing one time cursor (Zustand `useChartCursor`). Each panel plots a
 * min/max-downsampled series, and the cursor is drawn by a small overlay that
 * is the only subscriber to the cursor, so moving the mouse never re-renders
 * a chart.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { Card } from "@/components/ui/card";
import { formatDecimal } from "@/lib/i18n/format";
import { loadRecordingFrames, type TelemetryFrame } from "@/lib/telemetry-recorder";
import {
  AXIS_COLORS,
  CHART_ERROR,
  CHART_GRID,
  CHART_TICK,
  CHART_TOOLTIP_STYLE,
  CHART_WARNING,
  SERIES_COLORS,
  XYZ_COLORS,
} from "@/lib/theme/chart-palette";
import { measure } from "@/lib/units/format";
import { useChartCursor } from "@/stores/use-chart-cursor";
import { useSettingsStore } from "@/stores/settings-store";
import {
  buildSeries,
  downsampleSeries,
  EMPTY_SERIES,
  type SeriesData,
  type SeriesPoint,
} from "@/lib/flight-analysis/series-builder";
import { CustomChartBuilder } from "@/components/history/detail/charts/CustomChartBuilder";
import { StatisticsPanel } from "@/components/history/detail/charts/StatisticsPanel";
import { CorrelationPanel } from "@/components/history/detail/charts/CorrelationPanel";
import { VibrationSpectrogramPanel } from "@/components/history/detail/charts/VibrationSpectrogramPanel";
import type { FlightRecord, FlightEvent } from "@/lib/types";

interface ChartsTabProps {
  record: FlightRecord;
}

export function ChartsTab({ record }: ChartsTabProps) {
  const tq = useTranslations("history.chartsTab");
  const t = useTranslations("history");
  if (!record.recordingId) {
    return <Card title={tq("charts")} state="empty" emptyText={t("chartsNoRecording")} />;
  }
  return <ChartsTabLoaded recordingId={record.recordingId} record={record} />;
}

const EVENT_COLORS: Record<FlightEvent["severity"], string> = {
  info: SERIES_COLORS[0],
  warning: CHART_WARNING,
  error: CHART_ERROR,
};

const GRID = "grid grid-cols-1 gap-3 @min-[820px]:grid-cols-2 @min-[1500px]:grid-cols-3";

function ChartsTabLoaded({ recordingId, record }: { recordingId: string; record: FlightRecord }) {
  const tq = useTranslations("history.chartsTab");
  const t = useTranslations("history");
  const units = useSettingsStore((s) => s.units);
  const [series, setSeries] = useState<SeriesData>(EMPTY_SERIES);
  const [rawFrames, setRawFrames] = useState<TelemetryFrame[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadRecordingFrames(recordingId)
      .then((frames) => {
        if (cancelled) return;
        setSeries(buildSeries(frames));
        setRawFrames(frames);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [recordingId]);

  // Altitude and ground speed in the operator's units; the other series have
  // one unit everywhere.
  const altitude = useMemo(
    () => series.altitude.map((p) => ({ t: p.t, alt: measure("altitude", p.alt, units).value })),
    [series.altitude, units],
  );
  const speed = useMemo(() => {
    const convert = (v: number | undefined) => (v === undefined ? undefined : measure("speed", v, units).value);
    return series.speed.map((p) => ({ t: p.t, gs: convert(p.gs), as: convert(p.as) }));
  }, [series.speed, units]);

  if (loadError) {
    return (
      <Card title={tq("charts")}>
        <p className="text-xs text-status-error">{t("chartsLoadError")}: {loadError}</p>
      </Card>
    );
  }

  if (!loaded) {
    return (
      <div className="@container">
        <div className={GRID} role="status" aria-label={t("chartsLoading")}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-lg bg-bg-tertiary" />
          ))}
        </div>
      </div>
    );
  }

  const events = record.events;
  return (
    <div className="@container flex flex-col gap-3">
      <div className={GRID}>
        <ChartPanel
          title={tq("altitude", { unit: measure("altitude", 0, units).unit })}
          data={altitude}
          lines={[{ key: "alt", color: SERIES_COLORS[0], label: tq("altitudeShort") }]}
          events={events}
        />
        <ChartPanel
          title={tq("speed", { unit: measure("speed", 0, units).unit })}
          data={speed}
          lines={[
            { key: "gs", color: SERIES_COLORS[0], label: tq("groundSpeed") },
            { key: "as", color: SERIES_COLORS[1], label: tq("airspeed") },
          ]}
          events={events}
        />
        <ChartPanel
          title={tq("battery")}
          data={series.battery}
          lines={[
            { key: "v", color: SERIES_COLORS[1], label: tq("voltage") },
            { key: "pct", color: SERIES_COLORS[0], label: tq("remaining") },
          ]}
          events={events}
        />
        <ChartPanel
          title={tq("attitude")}
          data={series.attitude}
          lines={[
            { key: "roll", color: AXIS_COLORS.roll, label: tq("roll") },
            { key: "pitch", color: AXIS_COLORS.pitch, label: tq("pitch") },
            { key: "yaw", color: AXIS_COLORS.yaw, label: tq("yaw") },
          ]}
          events={events}
        />
        <ChartPanel
          title={tq("gpsQuality")}
          data={series.gps}
          lines={[
            { key: "sats", color: SERIES_COLORS[0], label: tq("satellites") },
            { key: "hdop", color: SERIES_COLORS[1], label: "HDOP" },
          ]}
          events={events}
        />
        <ChartPanel
          title={tq("vibrationMS")}
          data={series.vibration}
          lines={[
            { key: "vx", color: XYZ_COLORS.x, label: "X" },
            { key: "vy", color: XYZ_COLORS.y, label: "Y" },
            { key: "vz", color: XYZ_COLORS.z, label: "Z" },
          ]}
          events={events}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 @min-[1000px]:grid-cols-2">
        <CustomChartBuilder frames={rawFrames} />
        <CorrelationPanel frames={rawFrames} />
        <StatisticsPanel frames={rawFrames} />
        <VibrationSpectrogramPanel frames={rawFrames} />
      </div>
    </div>
  );
}

interface ChartPanelProps {
  title: string;
  data: SeriesPoint[];
  lines: { key: string; color: string; label: string }[];
  events?: FlightEvent[];
}

/** Chart margins and axis sizes; the cursor overlay maps time with the same plot box. */
const CHART_MARGIN = { top: 4, right: 4, bottom: 0, left: 0 };
const Y_AXIS_WIDTH = 36;
const X_AXIS_HEIGHT = 22;
const AXIS_TICK = { fill: CHART_TICK, fontSize: 11 };
const PLOT_LEFT_PX = CHART_MARGIN.left + Y_AXIS_WIDTH;
const PLOT_RIGHT_PX = CHART_MARGIN.right;

function ChartPanel({ title, data, lines, events }: ChartPanelProps) {
  const setCursor = useChartCursor((s) => s.setCursor);
  const locale = useLocale();

  const plotted = useMemo(() => downsampleSeries(data, lines.map((l) => l.key)), [data, lines]);
  const span = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const p of plotted) {
      if (p.t < min) min = p.t;
      if (p.t > max) max = p.t;
    }
    return { min, max };
  }, [plotted]);

  // Hide panel if no data so we don't render an empty axis stack.
  if (plotted.length === 0) return null;

  return (
    <Card
      title={title}
      trailing={
        lines.length > 1 && (
          <div className="flex gap-3 text-2xs text-text-secondary">
            {lines.map((l) => (
              <span key={l.key} className="flex items-center gap-1">
                <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ backgroundColor: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )
      }
    >
      <div className="relative h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={plotted}
            margin={CHART_MARGIN}
            onMouseMove={(state) => {
              const v = (state as { activeLabel?: number | string }).activeLabel;
              if (typeof v === "number") setCursor(v * 1000);
            }}
            onMouseLeave={() => setCursor(null)}
          >
            <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
            <XAxis
              dataKey="t"
              type="number"
              domain={["dataMin", "dataMax"]}
              height={X_AXIS_HEIGHT}
              tick={AXIS_TICK}
              tickFormatter={(s) => `${Math.round(s)}s`}
            />
            <YAxis tick={AXIS_TICK} width={Y_AXIS_WIDTH} />
            <Tooltip
              contentStyle={CHART_TOOLTIP_STYLE}
              labelFormatter={(s) => `t=${formatDecimal(s as number, 1, locale)}s`}
              formatter={(v) => (typeof v === "number" ? formatDecimal(v, { min: 0, max: 2 }, locale) : v)}
            />
            {lines.map((l) => (
              <Line
                key={l.key}
                type="monotone"
                dataKey={l.key}
                stroke={l.color}
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
                name={l.label}
              />
            ))}
            {events?.map((e, i) => (
              <ReferenceLine
                key={`${e.type}-${i}`}
                x={e.t / 1000}
                stroke={EVENT_COLORS[e.severity]}
                strokeDasharray="1 3"
                strokeOpacity={0.6}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
        <CursorLine minSec={span.min} maxSec={span.max} />
      </div>
    </Card>
  );
}

/** The shared time cursor, positioned over the plot box without touching the chart. */
function CursorLine({ minSec, maxSec }: { minSec: number; maxSec: number }) {
  const cursorMs = useChartCursor((s) => s.cursorMs);
  if (cursorMs === null || !(maxSec > minSec)) return null;
  const frac = (cursorMs / 1000 - minSec) / (maxSec - minSec);
  if (frac < 0 || frac > 1) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute border-l border-dashed border-accent-primary"
      style={{
        top: CHART_MARGIN.top,
        bottom: X_AXIS_HEIGHT + CHART_MARGIN.bottom,
        left: `calc(${PLOT_LEFT_PX}px + (100% - ${PLOT_LEFT_PX + PLOT_RIGHT_PX}px) * ${frac})`,
      }}
    />
  );
}
