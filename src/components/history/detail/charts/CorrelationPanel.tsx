"use client";

/**
 * Correlation Panel — pick X and Y fields, render scatter plot + Pearson r.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useMemo, useState, useRef, useEffect } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import type { TelemetryFrame } from "@/lib/telemetry-recorder";
import { CHART_GRID, CHART_TICK, SERIES_COLORS, resolveChartColor, withAlpha } from "@/lib/theme/chart-palette";
import { useFieldNames, withUnit } from "./use-field-names";

interface PickerField {
  channel: string;
  key: string;
  unit?: string;
}

const FIELDS: PickerField[] = [
  { channel: "position", key: "relativeAlt", unit: "m" },
  { channel: "position", key: "groundSpeed", unit: "m/s" },
  { channel: "position", key: "climbRate", unit: "m/s" },
  { channel: "attitude", key: "roll", unit: "°" },
  { channel: "attitude", key: "pitch", unit: "°" },
  { channel: "attitude", key: "yaw", unit: "°" },
  { channel: "battery", key: "voltage", unit: "V" },
  { channel: "battery", key: "current", unit: "A" },
  { channel: "battery", key: "remaining", unit: "%" },
  { channel: "vfr", key: "throttle", unit: "%" },
  { channel: "vfr", key: "groundspeed", unit: "m/s" },
  { channel: "vfr", key: "climb", unit: "m/s" },
  { channel: "gps", key: "satellites" },
  { channel: "gps", key: "hdop" },
  { channel: "vibration", key: "vibrationX", unit: "m/s²" },
  { channel: "vibration", key: "vibrationY", unit: "m/s²" },
  { channel: "vibration", key: "vibrationZ", unit: "m/s²" },
  { channel: "ekf", key: "velocityVariance" },
  { channel: "ekf", key: "posHorizVariance" },
];

/** Numeric samples of one field. Recorded attitude is already in degrees. */
function extractField(
  frames: TelemetryFrame[],
  channel: string,
  key: string,
): { t: number; v: number }[] {
  const pts: { t: number; v: number }[] = [];
  for (const f of frames) {
    if (f.channel !== channel) continue;
    const raw = (f.data as Record<string, unknown>)[key];
    if (typeof raw !== "number" || !isFinite(raw)) continue;
    pts.push({ t: f.offsetMs, v: raw });
  }
  return pts;
}

/** Pearson's r, or null when it is undefined: one sample, or a constant field. */
function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b) / n;
  const my = ys.reduce((a, b) => a + b) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  return denom === 0 ? null : num / denom;
}

interface CorrelationPanelProps {
  frames: TelemetryFrame[];
}

export function CorrelationPanel({ frames }: CorrelationPanelProps) {
  const tq = useTranslations("history.correlationPanel");
  const names = useFieldNames();
  const axisLabel = (f: PickerField) => `${names.channel(f.channel)} · ${withUnit(names.field(f.channel, f.key), f.unit)}`;
  const availableFields = useMemo(() => {
    const chans = new Set(frames.map((f) => f.channel));
    return FIELDS.filter((f) => chans.has(f.channel));
  }, [frames]);

  const [xField, setXField] = useState<PickerField | null>(null);
  const [yField, setYField] = useState<PickerField | null>(null);

  // Align X and Y by nearest time (within 100ms tolerance).
  const { xVals, yVals } = useMemo(() => {
    if (!xField || !yField) return { xVals: [] as number[], yVals: [] as number[] };
    const xPts = extractField(frames, xField.channel, xField.key);
    const yPts = extractField(frames, yField.channel, yField.key);
    if (xPts.length === 0 || yPts.length === 0) return { xVals: [], yVals: [] };

    // Match by nearest time
    const xOut: number[] = [];
    const yOut: number[] = [];
    let yIdx = 0;
    for (const xp of xPts) {
      while (yIdx < yPts.length - 1 && Math.abs(yPts[yIdx + 1].t - xp.t) < Math.abs(yPts[yIdx].t - xp.t)) {
        yIdx++;
      }
      if (Math.abs(yPts[yIdx].t - xp.t) < 200) {
        xOut.push(xp.v);
        yOut.push(yPts[yIdx].v);
      }
    }
    return { xVals: xOut, yVals: yOut };
  }, [frames, xField, yField]);

  const r = useMemo(() => pearson(xVals, yVals), [xVals, yVals]);

  const strength = Math.abs(r ?? 0);
  const rColor =
    strength > 0.7 ? "text-status-success" : strength > 0.4 ? "text-status-warning" : "text-text-tertiary";

  return (
    <Card title={tq("correlation")} padding={true}>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <FieldPicker label={tq("xAxis")} value={xField} options={availableFields} onChange={setXField} />
          <FieldPicker label={tq("yAxis")} value={yField} options={availableFields} onChange={setYField} />
        </div>
        {xField && yField && xVals.length > 0 && (
          <p className="font-mono text-xs text-text-primary tabular-nums">
            r = <span className={rColor}>{r === null ? "—" : r.toFixed(4)}</span>
            <span className="ml-2 text-text-tertiary">n = {xVals.length}</span>
          </p>
        )}
        {xField && yField && xVals.length > 0 && (
          <ScatterPlot
            xVals={xVals}
            yVals={yVals}
            xLabel={axisLabel(xField)}
            yLabel={axisLabel(yField)}
          />
        )}
        {xField && yField && xVals.length === 0 && (
          <p className="text-xs text-text-tertiary py-4 text-center">
            {tq("noOverlappingSamplesTryFields")}
          </p>
        )}
      </div>
    </Card>
  );
}

// ── Field picker ─────────────────────────────────────────────

function FieldPicker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: PickerField | null;
  options: PickerField[];
  onChange: (f: PickerField) => void;
}) {
  const tq = useTranslations("history.correlationPanel");
  const names = useFieldNames();
  return (
    <Select
      label={label}
      placeholder={tq("chooseField")}
      value={value ? `${value.channel}:${value.key}` : ""}
      onChange={(v) => {
        const [ch, k] = v.split(":");
        const f = options.find((o) => o.channel === ch && o.key === k);
        if (f) onChange(f);
      }}
      options={options.map((f) => ({
        value: `${f.channel}:${f.key}`,
        label: `${names.channel(f.channel)} · ${names.field(f.channel, f.key)}`,
      }))}
      searchable
    />
  );
}

// ── Scatter plot via uPlot ───────────────────────────────────

function ScatterPlot({
  xVals,
  yVals,
  xLabel,
  yLabel,
}: {
  xVals: number[];
  yVals: number[];
  xLabel: string;
  yLabel: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<uPlot | null>(null);

  useEffect(() => {
    if (!containerRef.current || xVals.length === 0) return;
    const el = containerRef.current;
    const width = el.clientWidth || 400;

    // Downsample for rendering
    const MAX_PTS = 10_000;
    const step = xVals.length > MAX_PTS ? Math.ceil(xVals.length / MAX_PTS) : 1;
    // Aligned (mode 1) data needs ascending X: sort the pairs by X. Lines are
    // off, so the plot is the point cloud of (x, y) pairs.
    const order: number[] = [];
    for (let i = 0; i < xVals.length; i += step) order.push(i);
    order.sort((a, b) => xVals[a] - xVals[b]);
    const data: uPlot.AlignedData = [order.map((i) => xVals[i]), order.map((i) => yVals[i])];

    // uPlot draws on a canvas, which cannot read CSS variables.
    const tick = resolveChartColor(CHART_TICK);
    const grid = resolveChartColor(CHART_GRID);
    const series = resolveChartColor(SERIES_COLORS[0]);
    const seriesFill = resolveChartColor(withAlpha(SERIES_COLORS[0], 0.15));
    const opts: uPlot.Options = {
      width,
      height: 200,
      cursor: { drag: { x: true, y: true, setScale: true } },
      scales: {
        x: { time: false },
      },
      axes: [
        {
          stroke: tick,
          grid: { stroke: grid, dash: [3, 3] },
          font: "9px JetBrains Mono, monospace",
          label: xLabel,
          labelFont: "9px JetBrains Mono, monospace",
          labelSize: 14,
        },
        {
          stroke: tick,
          grid: { stroke: grid, dash: [3, 3] },
          font: "9px JetBrains Mono, monospace",
          label: yLabel,
          labelFont: "9px JetBrains Mono, monospace",
          labelSize: 14,
          size: 52,
        },
      ],
      series: [
        {},
        {
          stroke: series,
          fill: seriesFill,
          paths: () => null, // scatter — no line
          points: {
            show: true,
            size: 3,
            fill: series,
            stroke: series,
          },
        },
      ],
    };

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    chartRef.current = new uPlot(opts, data, el);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [xVals, yVals, xLabel, yLabel]);

  useEffect(() => {
    if (!containerRef.current || !chartRef.current) return;
    const obs = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && chartRef.current) chartRef.current.setSize({ width: w, height: 200 });
    });
    obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, [xVals]);

  return <div ref={containerRef} className="w-full" />;
}
