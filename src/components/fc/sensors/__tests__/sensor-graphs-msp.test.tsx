/**
 * @module fc/sensors/sensor-graphs-msp.test
 * @description Betaflight and iNav readings reach the charts through the raw
 * IMU feed, in the units each firmware sends.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import type { RawImuCallback } from "@/lib/protocol/types/callbacks";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { SensorGraphsPage } from "../SensorGraphsPage";

type Reading = Parameters<RawImuCallback>[0];

beforeEach(() => {
  vi.useFakeTimers();
  useTelemetryStore.getState().attitude.clear();
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  vi.useRealTimers();
});

function openWith(firmwareType: "betaflight" | "inav", reading: Partial<Reading>) {
  let send: RawImuCallback = () => {};
  selectTestProtocol({
    isConnected: false,
    facets: { msp: {} },
    getVehicleInfo: () => ({ firmwareType, vehicleClass: "copter" }),
    onRawImu: (cb: RawImuCallback) => {
      send = cb;
      return () => {};
    },
  });
  renderWithIntl(<SensorGraphsPage />);
  act(() => {
    for (let i = 0; i < 2; i++) {
      send({ timestamp: Date.now(), xacc: 0, yacc: 0, zacc: 0, xgyro: 0, ygyro: 0, zgyro: 0, xmag: 0, ymag: 0, zmag: 0, ...reading });
      vi.advanceTimersByTime(500);
    }
  });
}
const pick = (name: string) => fireEvent.click(screen.getByText(name));

describe("SensorGraphsPage on an MSP link", () => {
  it("shows the rate in degrees per second as sent", () => {
    openWith("betaflight", { xgyro: 57 });
    expect(screen.getByText("57.0 °/s")).toBeInTheDocument();
  });

  it.each([["betaflight", "512.0 LSB"], ["inav", "9.8 m/s²"]] as const)("shows %s's acceleration as %s", (firmware, shown) => {
    openWith(firmware, { zacc: 512 });
    pick("Accelerometer");
    expect(screen.getByText(shown)).toBeInTheDocument();
  });

  it("says a board without a compass sends none", () => {
    openWith("betaflight", { zacc: 512 });
    pick("Compass");
    expect(screen.getByText("The vehicle is not sending compass readings.")).toBeInTheDocument();
  });
});
