/**
 * @description The flight HUD's readings with and without an FC attached: no
 * bars, no attitude, no mode where nothing is heard, never an invented
 * full-strength link or level aircraft.
 * @license GPL-3.0-only
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useDroneStore } from "@/stores/drone-store";
import { readHudFrame, signalBarsFromRssi } from "@/lib/hud-readings";

const NOW = 1_700_000_000_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  useTelemetryStore.getState().clear();
  useDroneStore.setState({
    armState: "disarmed",
    flightMode: "STABILIZE",
    lastHeartbeat: 0,
    connectionState: "disconnected",
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("HUD readings with no FC attached", () => {
  it("knows nothing: no attitude, no signal, no mode", () => {
    const hud = readHudFrame();
    expect(hud.pitch).toBeNull();
    expect(hud.roll).toBeNull();
    expect(hud.signalBars).toBeNull();
    expect(hud.mode).toBeNull();
    expect(hud.armed).toBeNull();
    expect(hud.batteryPct).toBeNull();
    expect(hud.satellites).toBeNull();
  });

  it("drops the flight mode rather than keep the last mode heard", () => {
    // A mode arrives, then the link goes silent past the heartbeat window.
    useDroneStore.setState({ flightMode: "GUIDED", lastHeartbeat: NOW });
    expect(readHudFrame().mode).toBe("GUIDED");

    vi.setSystemTime(NOW + 4000);
    expect(readHudFrame().mode).toBeNull();
  });
});

describe("HUD readings with a live FC", () => {
  it("reads the measured attitude and the measured bar count", () => {
    useTelemetryStore.getState().pushAttitude({
      timestamp: NOW,
      roll: 12,
      pitch: -4,
      yaw: 30,
      rollSpeed: 0,
      pitchSpeed: 0,
      yawSpeed: 0,
    });
    useTelemetryStore.getState().pushRadio({
      timestamp: NOW,
      rssi: 190,
      remrssi: 180,
      txbuf: 0,
      noise: 20,
      remnoise: 20,
      rxerrors: 0,
      fixed: 0,
      sourceSystemId: 51,
    });

    const hud = readHudFrame();
    expect(hud.pitch).toBe(-4);
    expect(hud.roll).toBe(12);
    expect(hud.signalBars).toBe(3);
  });

  it("distinguishes a measured dead link from an unmeasured one", () => {
    // 0 bars is a reading — the radio is being heard and reports nothing.
    expect(
      signalBarsFromRssi({
        timestamp: NOW,
        rssi: 0,
        remrssi: 0,
        txbuf: 0,
        noise: 0,
        remnoise: 0,
        rxerrors: 0,
        fixed: 0,
        sourceSystemId: 51,
      }),
    ).toBe(0);
    // A stale sample is not a reading at all.
    expect(
      signalBarsFromRssi({
        timestamp: NOW - 60_000,
        rssi: 250,
        remrssi: 250,
        txbuf: 0,
        noise: 0,
        remnoise: 0,
        rxerrors: 0,
        fixed: 0,
        sourceSystemId: 51,
      }),
    ).toBeNull();
    expect(signalBarsFromRssi(undefined)).toBeNull();
  });

  it("reads the unknown rssi value and an unknown radio scale as no data", () => {
    const sik = {
      timestamp: NOW,
      rssi: 200,
      remrssi: 0,
      txbuf: 0,
      noise: 0,
      remnoise: 0,
      rxerrors: 0,
      fixed: 0,
      sourceSystemId: 51,
    };
    expect(signalBarsFromRssi(sik)).toBe(3);
    // 255 is the field's "invalid / unknown" value, not full signal.
    expect(signalBarsFromRssi({ ...sik, rssi: 255 })).toBeNull();
    // A radio whose byte carries signed dBm (-128 with nothing received packs
    // to 128) must not be read on the SiK scale.
    expect(signalBarsFromRssi({ ...sik, rssi: 128, sourceSystemId: 3 })).toBeNull();
  });

  it("reads altitude as height above home, never MSL", () => {
    // A site 300 m above sea level, the aircraft 20 m above home.
    useTelemetryStore.getState().pushPosition({
      timestamp: NOW,
      lat: 12.97,
      lon: 77.59,
      alt: 320,
      relativeAlt: 20,
      heading: 90,
      groundSpeed: 4,
      airSpeed: 4,
      climbRate: 0,
    });
    useTelemetryStore.getState().pushVfr({
      timestamp: NOW,
      airspeed: 4,
      groundspeed: 4,
      heading: 90,
      throttle: 40,
      alt: 320,
      climb: 0,
    });
    expect(readHudFrame().alt).toBe(20);

    // Position goes stale while VFR_HUD keeps arriving: its MSL altitude is
    // not a substitute for height above home.
    vi.setSystemTime(NOW + 10_000);
    useTelemetryStore.getState().pushVfr({
      timestamp: NOW + 10_000,
      airspeed: 4,
      groundspeed: 4,
      heading: 90,
      throttle: 40,
      alt: 320,
      climb: 0,
    });
    expect(readHudFrame().alt).toBeNull();
  });
});
