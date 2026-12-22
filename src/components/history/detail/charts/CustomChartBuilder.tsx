"use client";

/**
 * Custom Chart Builder — plot any recorded channel's fields together, through
 * uPlot so long flights stay fast to zoom and pan. The channel registry, the
 * data extractor and the uPlot wrapper live under `./custom-chart/`.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import type { TelemetryFrame } from "@/lib/telemetry-recorder";
import { SERIES_COLORS } from "@/lib/theme/chart-palette";
import { CHANNEL_REGISTRY } from "./custom-chart/channel-registry";
import { UPlotChart } from "./custom-chart/UPlotChart";
import type { TraceConfig } from "./custom-chart/types";

/** Every field a recording can hold, keyed the way the picker names it. */
const FIELDS = new Map(
  CHANNEL_REGISTRY.flatMap((c) =>
    c.fields.map((f) => [
      `${c.channel}.${f.key}`,
      { channel: c.channel, field: f.key, name: `${c.label} · ${f.label}${f.unit ? ` (${f.unit})` : ""}` },
    ]),
  ),
);

export function CustomChartBuilder({ frames }: { frames: TelemetryFrame[] }) {
  const t = useTranslations("history.customChartBuilder");
  const [traces, setTraces] = useState<TraceConfig[]>([]);

  // Only channels the recording holds, and only fields not plotted yet.
  const options = useMemo(() => {
    const recorded = new Set(frames.map((f) => f.channel));
    const plotted = new Set(traces.map((tr) => tr.id));
    return CHANNEL_REGISTRY.filter((c) => recorded.has(c.channel)).map((c) => ({
      label: c.label,
      options: c.fields
        .map((f) => ({ value: `${c.channel}.${f.key}`, label: f.unit ? `${f.label} (${f.unit})` : f.label }))
        .filter((o) => !plotted.has(o.value)),
    }));
  }, [frames, traces]);

  const addTrace = (id: string) => {
    const field = FIELDS.get(id);
    if (!field) return;
    // The first colour no trace has, so removing one never repeats a colour.
    const color = SERIES_COLORS.find((c) => !traces.some((tr) => tr.color === c)) ?? SERIES_COLORS[0];
    setTraces([...traces, { id, channel: field.channel, field: field.field, color }]);
  };

  return (
    <Card
      title={t("customChart")}
      trailing={
        traces.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setTraces([])}>{t("clear")}</Button>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2 pb-2">
        <div className="w-52">
          <Select
            ariaLabel={t("addTrace")}
            placeholder={t("addTrace")}
            value=""
            options={options}
            onChange={addTrace}
            searchable
          />
        </div>
        {traces.map((tr) => {
          const name = FIELDS.get(tr.id)?.name ?? tr.id;
          return (
            <span key={tr.id} className="inline-flex items-center gap-1.5 rounded-sm bg-bg-tertiary px-1.5 py-0.5 text-2xs">
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: tr.color }} />
              {name}
              <button
                type="button"
                aria-label={t("removeTrace", { name })}
                onClick={() => setTraces(traces.filter((other) => other.id !== tr.id))}
                className="cursor-pointer text-text-tertiary hover:text-text-primary focus-ring"
              >
                <X size={12} aria-hidden />
              </button>
            </span>
          );
        })}
      </div>
      {traces.length > 0 ? (
        <UPlotChart frames={frames} traces={traces} />
      ) : (
        <p className="m-auto py-6 text-center text-xs text-text-tertiary">{t("buildACustomChartFrom")}</p>
      )}
    </Card>
  );
}
