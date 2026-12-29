/**
 * @description The flight display draws only what it was told: no horizon and
 * no last-known values once the vehicle goes silent.
 * @license GPL-3.0-only
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { useDroneStore } from "@/stores/drone-store";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { drawFlightDisplay, type FlightDisplayPalette } from "../flight/draw-flight-display";
import { readFlightDisplay } from "../flight/read-flight-display";

const NOW = 1_700_000_000_000;
const palette = Object.fromEntries(
  ["ink", "muted", "good", "warn", "crit", "accent", "skyTop", "skyLow", "groundHigh", "groundLow", "box"].map((k) => [k, k]),
) as unknown as FlightDisplayPalette;
const labels = { armed: "ARMED", disarmed: "DISARMED", noAttitude: "NO ATTITUDE", noFix: "NO FIX", sats: " sat" };

/** Everything the display wrote, and whether it painted a sky. */
function paint(overPicture = false) {
  const texts: string[] = [];
  let gradients = 0;
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === "fillText") return (text: string) => texts.push(text);
      if (key === "createLinearGradient") return () => (gradients++, { addColorStop: () => {} });
      return key in target ? target[key as string] : () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  drawFlightDisplay(ctx, 440, 330, readFlightDisplay(), palette, labels, { overPicture, batteryBand: undefined });
  return { texts, sky: gradients > 0 };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  useTelemetryStore.getState().clear();
  useDroneStore.setState({ armState: "armed", flightMode: "GUIDED", lastHeartbeat: NOW });
  useTelemetryStore.getState().pushAttitude({ timestamp: NOW, roll: 12, pitch: -4, yaw: 30 });
  useTelemetryStore.getState().pushBattery({ timestamp: NOW, voltage: 22.2, remaining: 71 });
});
afterEach(() => vi.useRealTimers());

describe("flight display", () => {
  it("draws the horizon, arm state, mode and battery it is given", () => {
    const { texts, sky } = paint();
    expect(sky).toBe(true);
    expect(texts).toEqual(expect.arrayContaining(["ARMED", "GUIDED", "71% 22.2V"]));
    expect(texts).not.toContain("NO ATTITUDE");
  });

  it("leaves the sky out over a picture but keeps the symbology", () => {
    const { texts, sky } = paint(true);
    expect(sky).toBe(false);
    expect(texts).toContain("ARMED");
  });

  it("leaves out a heading mark the heading box would half cover", () => {
    useTelemetryStore.getState().pushVfr({ timestamp: NOW, airspeed: 0, groundspeed: 0, heading: 56, throttle: 0, alt: 0, climb: 0 });
    const { texts } = paint();
    expect(texts).toContain("056");
    expect(texts).toContain("75");
    expect(texts).not.toContain("60");
  });

  it("goes dark once the vehicle is silent", () => {
    vi.setSystemTime(NOW + 10_000);
    const { texts, sky } = paint();
    expect(sky).toBe(false);
    expect(texts).toContain("NO ATTITUDE");
    for (const old of ["ARMED", "GUIDED", "71% 22.2V"]) expect(texts).not.toContain(old);
    expect(texts).toContain(NO_DATA_GLYPH);
  });
});
