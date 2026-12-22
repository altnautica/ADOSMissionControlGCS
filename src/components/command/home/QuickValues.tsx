"use client";

/**
 * @module home/QuickValues
 * @description The operator's own large readings. Editing turns each into a
 * picker, so any reading the node has can take any place; the choice is kept
 * per profile.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { NO_VALUE } from "@/components/ui/stat";
import { useThrottledTelemetryVersion } from "@/hooks/use-throttled-telemetry-version";
import { useClockTick } from "@/lib/agent/freshness";
import { useBatteryThresholds, type BatteryThresholds } from "@/lib/battery-bands";
import { cn } from "@/lib/utils";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useNodeHomePrefs, useNodeHomeStore } from "@/stores/node-home-store";
import { METRICS, readMetric, resolveQuick, type Metric, type MetricSource } from "./metrics";

const TONE: Record<string, string> = {
  warning: "text-status-warning",
  error: "text-status-error",
};

function QuickValue({ metric, thresholds }: { metric: Metric; thresholds: BatteryThresholds }) {
  const t = useTranslations("nodeHome.metrics");
  const { value, tone } = readMetric(metric, thresholds);
  return (
    <div className="flex min-w-0 flex-col justify-center rounded-md bg-bg-tertiary/50 px-2.5 py-1.5" data-metric={metric.id}>
      <span className="truncate text-2xs text-text-tertiary">{t(metric.labelKey)}</span>
      <span
        className={cn(
          "truncate font-mono text-xl font-semibold leading-tight @min-[480px]:text-2xl tabular-nums",
          value === null ? "text-text-tertiary" : (tone && TONE[tone]) || "text-text-primary",
        )}
      >
        {value ?? NO_VALUE}
        {value !== null && metric.unit && (
          <span className="ml-1 text-xs font-normal text-text-tertiary">{metric.unit}</span>
        )}
      </span>
    </div>
  );
}

export function QuickValues({ profile, defaults, sources }: {
  profile: string;
  defaults: readonly string[];
  sources: ReadonlySet<MetricSource>;
}) {
  const t = useTranslations("nodeHome");
  const tMetric = useTranslations("nodeHome.metrics");
  const [editing, setEditing] = useState(false);
  const stored = useNodeHomePrefs(profile).quick;
  const update = useNodeHomeStore((s) => s.update);
  const thresholds = useBatteryThresholds();
  // Four times a second is as fast as a number can be read; the clock tick
  // lets a reading whose stream stopped fall back to a dash.
  useThrottledTelemetryVersion();
  useAgentSystemStore((s) => s.resources);
  useClockTick();

  const shown = resolveQuick(stored, defaults, sources);
  const offered = METRICS.filter((m) => sources.has(m.source));
  const save = (ids: string[]) => update(profile, { quick: ids });
  const ids = shown.map((m) => m.id);
  const unused = offered.filter((m) => !ids.includes(m.id));

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <div className="grid flex-1 auto-rows-[minmax(3.5rem,1fr)] grid-cols-2 gap-1.5 @min-[340px]:grid-cols-3 @min-[900px]:grid-cols-5">
        {shown.map((metric, index) =>
          editing ? (
            <div key={metric.id} className="flex min-w-0 items-center gap-1 rounded-md bg-bg-tertiary/50 px-2">
              <div className="min-w-0 flex-1">
                <Select
                  compact
                  searchable
                  ariaLabel={t("quickSlot", { n: index + 1 })}
                  value={metric.id}
                  options={[metric, ...unused].map((m) => ({ value: m.id, label: tMetric(m.labelKey) }))}
                  onChange={(next) => save(ids.map((id) => (id === metric.id ? next : id)))}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                icon={<X size={14} aria-hidden />}
                disabled={shown.length === 1}
                aria-label={t("quickRemove", { name: tMetric(metric.labelKey) })}
                onClick={() => save(ids.filter((id) => id !== metric.id))}
              />
            </div>
          ) : (
            <QuickValue key={metric.id} metric={metric} thresholds={thresholds} />
          ),
        )}
        {editing && unused.length > 0 && (
          <button
            type="button"
            onClick={() => save([...ids, unused[0].id])}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-border-strong text-xs text-text-secondary transition-colors duration-press hover:text-text-primary focus-ring"
          >
            <Plus size={14} aria-hidden />
            {t("quickAdd")}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-none items-center justify-end gap-1">
        {editing && stored && (
          <Button variant="ghost" size="sm" icon={<RotateCcw size={12} aria-hidden />} onClick={() => update(profile, { quick: undefined })}>
            {t("quickReset")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          icon={editing ? <Check size={12} aria-hidden /> : <Pencil size={12} aria-hidden />}
          onClick={() => setEditing((v) => !v)}
          aria-pressed={editing}
        >
          {t(editing ? "quickDone" : "quickEdit")}
        </Button>
      </div>
    </div>
  );
}
