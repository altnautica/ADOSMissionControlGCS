/**
 * @module mock/agent/battery
 * @description Demo answer for the battery-health route: the focused drone's
 * own pack, read from its live telemetry, with a time-to-reserve prediction
 * while it flies. One drone's pack carries a cell-divergence warning.
 * Thresholds come from the live demo config's `battery.*` block, so an edit on
 * the Setup segment reads back on the Live one, and disabling the engine there
 * empties the pack list the same way the agent does.
 * @license GPL-3.0-only
 */

import type { BatteryConfig, BatteryHealth, PackHealth } from "@/lib/agent/agent-api.generated";
import { knownRemainingPct } from "@/lib/battery";
import { getMockConfig, mockConfigDeviceId } from "./config";
import { demoFc } from "./focused-vehicle";
import { startTime } from "./utils";

/** The drone with a weak third cell, and how far that cell is below the rest. */
const WEAK_CELL_DRONE = "alpha-1";
const WEAK_CELL_INDEX = 2;
const WEAK_CELL_MV = 80;
/** When the seeded divergence first fired: shortly after the demo booted. */
const DIVERGENCE_FIRST_SEEN_MS = startTime + 5_000;

/** How fast a flying demo pack empties, percent a second. */
const DRAIN_PCT_PER_S = 0.044;
const NOMINAL_CELL_V = 3.7;

const DEFAULT_THRESHOLDS: BatteryConfig = {
  enabled: true,
  low_cell_mv: 3500,
  critical_cell_mv: 3300,
  cell_divergence_mv: 50,
  voltage_drop_mv_per_s: 500,
  temp_spike_dc_per_s: 50,
  predictive_window_s: 30,
  reserve_percent: 25,
};

const round = (value: number, digits: number) => Number(value.toFixed(digits));

export function buildMockBatteryHealth(nowMs: number): BatteryHealth {
  const block = getMockConfig().battery;
  const thresholds: BatteryConfig =
    block && typeof block === "object"
      ? { ...DEFAULT_THRESHOLDS, ...(block as Partial<BatteryConfig>) }
      : DEFAULT_THRESHOLDS;
  const base = { stale: false, updated_at_ms: nowMs, thresholds };
  if (!thresholds.enabled) return { ...base, enabled: false, packs: [] };
  const pack = focusedPack(nowMs, thresholds);
  return { ...base, enabled: true, packs: pack ? [pack] : [] };
}

/** The focused drone's pack as the agent reports it; null without one. */
function focusedPack(nowMs: number, thresholds: BatteryConfig): PackHealth | null {
  const deviceId = mockConfigDeviceId();
  const fc = demoFc(deviceId);
  if (!fc?.battery) return null;
  const battery = fc.battery;
  const remaining = knownRemainingPct(battery.remaining);
  if (remaining === null) return null;

  const flying = fc.armState === "armed";
  const current = flying ? (battery.current ?? 0) : 0;
  // Without a cell report, the count that puts a cell at 3.3 V empty and 4.2 V full.
  const cells = battery.cellVoltages?.length || Math.round(battery.voltage / (3.3 + 0.009 * remaining));
  const weakMv = deviceId === WEAK_CELL_DRONE ? WEAK_CELL_MV : 0;
  const strongCellV = (battery.voltage + weakMv / 1000) / cells;
  const cellVoltages = Array.from({ length: cells }, (_, i) =>
    round(strongCellV - (i === WEAK_CELL_INDEX ? weakMv / 1000 : 0), 3),
  );
  const minCellV = Math.min(...cellVoltages);
  const maxCellV = Math.max(...cellVoltages);
  const diverged = weakMv > thresholds.cell_divergence_mv;
  const consumedMah = battery.consumed ?? null;
  const reserve = thresholds.reserve_percent;

  return {
    id: 0,
    source: "mavlink",
    stale: false,
    cells_plausible: true,
    cell_voltages_v: cellVoltages,
    weakest_cell_index: weakMv > 0 ? WEAK_CELL_INDEX : null,
    min_cell_v: minCellV,
    max_cell_v: maxCellV,
    divergence_mv: weakMv,
    voltage_v: round(battery.voltage, 2),
    current_a: round(current, 1),
    power_w: Math.round(battery.voltage * current),
    remaining_pct: Math.round(remaining),
    temperature_c: battery.temperature == null ? null : round(battery.temperature, 1),
    consumed_mah: consumedMah === null ? null : Math.round(consumedMah),
    consumed_wh: consumedMah === null ? null : round((consumedMah / 1000) * NOMINAL_CELL_V * cells, 1),
    prediction: flying
      ? {
          state: remaining > reserve ? "normal" : "past",
          eta_s: remaining > reserve ? Math.round((remaining - reserve) / DRAIN_PCT_PER_S) : null,
          drop_pct_per_s: DRAIN_PCT_PER_S,
          mean_current_a: round(current, 1),
        }
      : { state: "idle", eta_s: null, drop_pct_per_s: null, mean_current_a: null },
    anomalies: diverged
      ? [
          {
            rule: "cell_divergence",
            severity: "warning",
            value: weakMv,
            threshold: thresholds.cell_divergence_mv,
            first_seen_ms: DIVERGENCE_FIRST_SEEN_MS,
            last_seen_ms: nowMs,
            cleared_at_ms: null,
          },
        ]
      : [],
    history: diverged
      ? [
          {
            rule: "cell_divergence",
            severity: "warning",
            state: "raised",
            at_ms: DIVERGENCE_FIRST_SEEN_MS,
            value: weakMv,
          },
        ]
      : [],
  };
}
