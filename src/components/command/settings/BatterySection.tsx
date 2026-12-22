"use client";

/**
 * @module command/settings/BatterySection
 * @description The thresholds the node's battery engine checks every
 * flight-controller battery report against. The bounds are the agent's own
 * validation bounds, and the critical cell stays below the low cell, as the
 * node requires.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { ConfigIntField, ConfigToggleField } from "./ConfigFields";

const CELL_FIELDS = [
  { key: "low_cell_mv", name: "lowCellMv", min: 2500, max: 4200 },
  { key: "critical_cell_mv", name: "criticalCellMv", min: 2500, max: 4000 },
  { key: "cell_divergence_mv", name: "cellDivergenceMv", min: 10, max: 500 },
] as const;

const TREND_FIELDS = [
  { key: "voltage_drop_mv_per_s", name: "voltageDropMvPerS", min: 100, max: 5000 },
  { key: "temp_spike_dc_per_s", name: "tempSpikeDcPerS", min: 5, max: 200 },
  { key: "predictive_window_s", name: "predictiveWindowS", min: 5, max: 300 },
  { key: "reserve_percent", name: "reservePercent", min: 5, max: 50 },
] as const;

export function BatterySection() {
  const t = useTranslations("nodeSettings.battery");
  const field = (f: (typeof CELL_FIELDS | typeof TREND_FIELDS)[number]) => (
    <ConfigIntField
      key={f.key}
      configKey={`battery.${f.key}`}
      label={t(`${f.name}Label`)}
      help={t(`${f.name}Hint`)}
      min={f.min}
      max={f.max}
      rule={
        f.key === "critical_cell_mv"
          ? (critical, read) => (critical >= Number(read("battery.low_cell_mv") || Infinity) ? t("crossed") : null)
          : f.key === "low_cell_mv"
            ? (low, read) => (low <= Number(read("battery.critical_cell_mv") || 0) ? t("crossed") : null)
            : undefined
      }
    />
  );
  return (
    <CardPairs>
      <Card title={t("cellsTitle")} help={t("orderNote")}>
        <ConfigToggleField configKey="battery.enabled" label={t("enabledLabel")} help={t("enabledHint")} />
        {CELL_FIELDS.map(field)}
      </Card>
      <Card title={t("trendTitle")}>{TREND_FIELDS.map(field)}</Card>
    </CardPairs>
  );
}
