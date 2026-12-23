/**
 * @module units/format
 * @description Units-aware display formatters (metric / imperial). Geometry math
 * stays in meters everywhere; only the display layer converts, following the
 * settings `units` choice.
 * @license GPL-3.0-only
 */

import type { UnitSystem } from "@/stores/settings-store-types";

const FT_PER_M = 3.280839895;
const MI_PER_M = 1 / 1609.344;
const FT2_PER_M2 = FT_PER_M * FT_PER_M;
const ACRE_PER_M2 = 1 / 4046.8564224;
const HA_PER_M2 = 1 / 10_000;
const MPH_PER_MS = 2.236936292;

export type MeasureKind = "distance" | "altitude" | "speed";

/** A stored metric value converted for display, with its unit and precision. */
export function measure(
  kind: MeasureKind,
  value: number,
  system: UnitSystem,
): { value: number; unit: string; digits: number } {
  const imperial = system === "imperial";
  if (kind === "speed") {
    return { value: imperial ? value * MPH_PER_MS : value, unit: imperial ? "mph" : "m/s", digits: 1 };
  }
  if (kind === "distance" && Math.abs(value) >= (imperial ? 1 / MI_PER_M : 1000)) {
    return { value: imperial ? value * MI_PER_M : value / 1000, unit: imperial ? "mi" : "km", digits: 2 };
  }
  return { value: imperial ? value * FT_PER_M : value, unit: imperial ? "ft" : "m", digits: 0 };
}

/** What an entry field holds: a length kept in metres or a speed kept in m/s. */
export type EntryKind = "length" | "speed";

const perMetric = (kind: EntryKind, system: UnitSystem) =>
  system === "metric" ? 1 : kind === "speed" ? MPH_PER_MS : FT_PER_M;

/** A stored metric value in the operator's units, without rounding. */
export function toDisplay(kind: EntryKind, value: number, system: UnitSystem): number {
  return value * perMetric(kind, system);
}

/** A typed value back in metric, free of the division's rounding noise. */
export function fromDisplay(kind: EntryKind, value: number, system: UnitSystem): number {
  return system === "metric" ? value : Number((value / perMetric(kind, system)).toFixed(6));
}

/** Format a distance (meters) for display in the given unit system. */
export function formatDistance(meters: number, system: UnitSystem = "metric"): string {
  if (!Number.isFinite(meters)) return "—";
  if (system === "imperial") {
    const ft = meters * FT_PER_M;
    if (Math.abs(meters) >= 1609.344) return `${(meters * MI_PER_M).toFixed(2)} mi`;
    return `${Math.round(ft)} ft`;
  }
  if (Math.abs(meters) >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/** Format an area (square meters) for display in the given unit system. */
export function formatArea(sqMeters: number, system: UnitSystem = "metric"): string {
  if (!Number.isFinite(sqMeters)) return "—";
  if (system === "imperial") {
    if (sqMeters >= 4046.8564224) return `${(sqMeters * ACRE_PER_M2).toFixed(2)} ac`;
    return `${Math.round(sqMeters * FT2_PER_M2)} ft²`;
  }
  if (sqMeters >= 1e6) return `${(sqMeters / 1e6).toFixed(2)} km²`;
  if (sqMeters >= 10_000) return `${(sqMeters * HA_PER_M2).toFixed(2)} ha`;
  return `${Math.round(sqMeters)} m²`;
}

/** Format a speed (m/s) for display in the given unit system. */
export function formatSpeed(metersPerSecond: number, system: UnitSystem = "metric"): string {
  if (!Number.isFinite(metersPerSecond)) return "—";
  if (system === "imperial") return `${(metersPerSecond * MPH_PER_MS).toFixed(1)} mph`;
  return `${metersPerSecond.toFixed(1)} m/s`;
}

/** Format an altitude (meters) for display in the given unit system. */
export function formatAltitude(meters: number, system: UnitSystem = "metric"): string {
  if (!Number.isFinite(meters)) return "—";
  if (system === "imperial") return `${Math.round(meters * FT_PER_M)} ft`;
  return `${Math.round(meters)} m`;
}

/** Short unit suffix for the given quantity, for compact labels/axes. */
export function unitSuffix(kind: "distance" | "altitude" | "speed", system: UnitSystem = "metric"): string {
  if (system === "imperial") return kind === "speed" ? "mph" : "ft";
  return kind === "speed" ? "m/s" : "m";
}
