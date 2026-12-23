/**
 * @module use-unit-format
 * @description Readings in the operator's units and number format, for the
 * planner, Simulate and Flight logs. An absent value is a dash, never 0.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useLocale } from "next-intl";

import { formatDecimal } from "@/lib/i18n/format";
import { measure, toDisplay, unitSuffix, type MeasureKind } from "@/lib/units/format";
import { useSettingsStore } from "@/stores/settings-store";

type Reading = number | null | undefined;

export interface UnitFormat {
  /** Value and unit apart, for a tile that styles them separately; both undefined when absent. */
  parts: (kind: MeasureKind, value: Reading) => { value?: string; unit?: string };
  distance: (metres: Reading) => string;
  altitude: (metres: Reading) => string;
  /** A short length where a tenth matters, such as the gap between survey lines. */
  spacing: (metres: Reading) => string;
  speed: (metresPerSecond: Reading) => string;
}

export function useUnitFormat(): UnitFormat {
  const system = useSettingsStore((s) => s.units);
  const locale = useLocale();
  return useMemo(() => {
    const parts: UnitFormat["parts"] = (kind, value) => {
      if (value === null || value === undefined || !Number.isFinite(value)) return {};
      const m = measure(kind, value, system);
      return { value: formatDecimal(m.value, m.digits, locale), unit: m.unit };
    };
    const text = (kind: MeasureKind) => (value: Reading) => {
      const p = parts(kind, value);
      return p.value === undefined ? "—" : `${p.value} ${p.unit}`;
    };
    const spacing = (metres: Reading) => {
      if (metres === null || metres === undefined || !Number.isFinite(metres)) return "—";
      return `${formatDecimal(toDisplay("length", metres, system), 1, locale)} ${unitSuffix("distance", system)}`;
    };
    return { parts, distance: text("distance"), altitude: text("altitude"), spacing, speed: text("speed") };
  }, [system, locale]);
}
