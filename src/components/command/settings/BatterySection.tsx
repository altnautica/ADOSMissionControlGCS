"use client";

/**
 * @module command/settings/BatterySection
 * @description The thresholds the node's battery engine checks every
 * flight-controller battery report against. The critical cell stays below the
 * low cell, as the node requires.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { ConfigNumberField, ConfigToggleField } from "./ConfigFields";

const CELL_FIELDS = [
  { key: "low_cell_mv", name: "lowCellMv", unit: "mV" },
  { key: "critical_cell_mv", name: "criticalCellMv", unit: "mV" },
  { key: "cell_divergence_mv", name: "cellDivergenceMv", unit: "mV" },
] as const;

const TREND_FIELDS = [
  { key: "voltage_drop_mv_per_s", name: "voltageDropMvPerS", unit: "mV/s" },
  // Stored in tenths of a degree, which its label says.
  { key: "temp_spike_dc_per_s", name: "tempSpikeDcPerS", unit: undefined },
  { key: "predictive_window_s", name: "predictiveWindowS", unit: "s" },
  { key: "reserve_percent", name: "reservePercent", unit: "%" },
] as const;

export function BatterySection() {
  const t = useTranslations("nodeSettings.battery");
  const field = (f: (typeof CELL_FIELDS | typeof TREND_FIELDS)[number]) => (
    <ConfigNumberField
      key={f.key}
      configKey={`battery.${f.key}`}
      label={t(`${f.name}Label`)}
      unit={f.unit}
      help={t(`${f.name}Hint`)}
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
