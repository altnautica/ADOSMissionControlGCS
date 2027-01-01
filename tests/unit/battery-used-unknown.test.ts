/**
 * A flight that reported no usable battery percentage has an unknown battery
 * use, never 0 %. Remaining = -1 is the autopilot's "not measured".
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect } from "vitest";
import { computeFlightStats } from "@/lib/flight-lifecycle/stats";
import { buildSeries } from "@/lib/flight-analysis/series-builder";
import { dataflashToFlightRecords } from "@/lib/dataflash/to-flight-record";
import type { DataflashRecord } from "@/lib/dataflash/parser";
import { ulogToFlightRecords } from "@/lib/ulog/to-flight-record";
import type { TelemetryFrame } from "@/lib/telemetry-recorder";

const battery = (offsetMs: number, remaining: number, voltage = 16): TelemetryFrame => ({
  offsetMs,
  channel: "battery",
  data: { voltage, remaining },
});

describe("battery used", () => {
  it("is unknown when the pack only reports -1 remaining", () => {
    const stats = computeFlightStats([battery(0, -1, 16.8), battery(60_000, -1, 15.2)]);
    expect(stats.batteryUsed).toBeUndefined();
  });

  it("is unknown when the flight has no battery frames", () => {
    expect(computeFlightStats([]).batteryUsed).toBeUndefined();
  });

  it("is the drop in remaining percent when measured", () => {
    expect(computeFlightStats([battery(0, 90), battery(60_000, 62)]).batteryUsed).toBe(28);
  });

  it("charts -1 remaining as a gap, not as an empty pack", () => {
    const series = buildSeries([battery(0, -1), battery(1000, 80)]);
    expect(series.battery.map((p) => p.pct)).toEqual([undefined, 80]);
  });
});

describe("battery used on an imported log", () => {
  const S = 1_000_000; // µs per second

  const ulogFlight = (rows: { voltage_v: number; remaining: number }[]) => {
    const data = new Map([["battery_status", rows.map((r, i) => ({ timestamp: i * 60 * S, ...r }))]]);
    const [flight] = ulogToFlightRecords({ data } as unknown as Parameters<typeof ulogToFlightRecords>[0], "file");
    return flight;
  };

  const dataflashFlights = (messages: Record<string, DataflashRecord[]>) =>
    dataflashToFlightRecords({
      formats: new Map(),
      params: new Map(),
      messages: new Map(Object.entries(messages)),
      counts: new Map(),
      bytesRead: 0,
      resyncSkipped: 0,
    });

  it("is the drop in remaining percent of a PX4 log, not the drop in voltage", () => {
    const { record, frames } = ulogFlight([
      { voltage_v: 16.6, remaining: 0.95 },
      { voltage_v: 14.8, remaining: 0.3 },
    ]);
    expect(record.batteryUsed).toBe(65);
    expect(record.batteryUsed).toBe(computeFlightStats(frames).batteryUsed);
  });

  it("falls back to the voltage drop of a PX4 log with no estimate", () => {
    const { record } = ulogFlight([
      { voltage_v: 16, remaining: -1 },
      { voltage_v: 14, remaining: -1 },
    ]);
    expect(record.batteryUsed).toBe(13);
  });

  it("counts each dataflash flight from the charge it armed with", () => {
    const bat = (t: number, Volt: number, RemPct: number) => ({ TimeUS: t * S, Inst: 0, Volt, RemPct });
    const flights = dataflashFlights({
      EV: [
        { TimeUS: 10 * S, Id: 10 },
        { TimeUS: 70 * S, Id: 11 },
        { TimeUS: 100 * S, Id: 10 },
        { TimeUS: 160 * S, Id: 11 },
      ],
      BAT: [bat(10, 16.8, 100), bat(70, 15.6, 60), bat(100, 15.7, 60), bat(160, 14.9, 30)],
    });
    expect(flights.map((f) => f.record.batteryUsed)).toEqual([40, 30]);
  });
});
