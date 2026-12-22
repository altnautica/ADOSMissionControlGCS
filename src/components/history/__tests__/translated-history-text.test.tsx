/**
 * @license GPL-3.0-only
 *
 * Flight findings, chart fields and compliance alerts are worded from locale
 * keys: every key the code can ask for exists, and an entry stored without its
 * data keeps the text it was stored with.
 */

import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { createTranslator } from "next-intl";

import messages from "../../../../locales/en.json";
import { IntlWrapper } from "../../../../tests/helpers/intl-wrapper";
import { CHANNEL_REGISTRY } from "../detail/charts/custom-chart/channel-registry";
import { useFieldNames } from "../detail/charts/use-field-names";
import { useFindingText } from "../use-finding-text";
import { analyzeFlight } from "@/lib/flight-analysis/analyzer";
import { runComplianceChecks } from "@/lib/compliance/monitor";

const day = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("flight findings", () => {
  const finding = () => renderHook(() => useFindingText(), { wrapper: IntlWrapper }).result.current;

  it("words an analyzed flight from its data", () => {
    const { events, flags } = analyzeFlight([
      { offsetMs: 0, channel: "gps", data: { satellites: 14, hdop: 4, fixType: 3 } },
      { offsetMs: 1000, channel: "gps", data: { satellites: 4, hdop: 4, fixType: 3 } },
      { offsetMs: 2000, channel: "battery", data: { voltage: 16, remaining: 5 } },
      { offsetMs: 2500, channel: "battery", data: { voltage: 10, remaining: 5 } },
    ]);
    const text = finding();
    expect(events.map(text.event)).toEqual(["GPS satellites dropped from 14 to 4", "Battery critical (5%)"]);
    expect(flags.map((f) => text.flag(f).message)).toEqual([
      "Battery voltage dropped 6.00 V within 1000 ms.",
      expect.stringContaining("HDOP 4.00"),
    ]);
  });

  it("keeps the stored text of an operator's note and of an entry without data", () => {
    const text = finding();
    expect(text.event({ t: 0, type: "manual_note", severity: "info", label: "Checked by me" })).toBe("Checked by me");
    expect(text.event({ t: 0, type: "gps_glitch", severity: "warning", label: "GPS glitch (1.2 s)" })).toBe("GPS glitch (1.2 s)");
    expect(text.flag({ type: "vibration_high", severity: "warning", message: "Stored" }).message).toBe("Stored");
  });
});

describe("chart field names", () => {
  it("names every channel and field a recording can hold", () => {
    const names = renderHook(() => useFieldNames(), { wrapper: IntlWrapper }).result.current;
    for (const c of CHANNEL_REGISTRY) {
      expect(names.channel(c.channel)).not.toContain("telemetryFields");
      for (const f of c.fields) expect(names.field(c.channel, f.key)).not.toContain("telemetryFields");
    }
    expect(names.field("rc", "ch3")).toBe("CH3");
    expect(names.field("vfr", "climb")).toBe("Climb rate");
  });
});

describe("compliance alerts", () => {
  it("has a text for every alert the checks can raise", () => {
    const t = createTranslator({
      locale: "en",
      messages,
      namespace: "history.complianceAlert",
      onError: (err) => {
        throw err;
      },
    }) as unknown as (key: string, values?: Record<string, string | number>) => string;
    const seen: string[] = [];
    for (const [expiry, cycles, hours] of [[day(-2), 210, 100], [day(5), 160, 91]] as const) {
      const alerts = runComplianceChecks(
        { pilotLicenseExpiry: expiry, operatorCertExpiry: expiry, insuranceExpiry: expiry },
        { a: { id: "a", name: "Heron", airworthinessExpiry: expiry, nextMaintenanceDueHours: 100, totalFlightHours: hours } as never },
        { b: { id: "b", label: "Pack 1", cycleCount: cycles } as never },
        { e: { id: "e", label: "Motor", inspectionIntervalHours: 100, totalFlightHours: hours } as never },
      );
      for (const a of alerts) seen.push(t(a.title.key, a.title.values), t(a.message.key, a.message.values));
    }
    expect(seen).toContain("Heron: airworthiness expired");
    expect(seen).toContain("Expires in 5 days.");
    expect(seen).toContain("Pack 1: 210 cycles");
    expect(seen).toContain("Heron: maintenance due soon");
  });
});
