/**
 * @license GPL-3.0-only
 *
 * ArduPilot zeroes its airspeed sensors with the ground pressure command, which
 * reports the barometer first. Only what it says about the airspeed sensor
 * ends the airspeed calibration.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { MockProtocol } from "@/mock/mock-protocol";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/use-armed-lock", () => ({ useArmedLock: () => ({ isHardBlocked: false, hardBlockMessage: "" }) }));

import { useCalibrationEngine } from "../useCalibrationEngine";

let protocol: MockProtocol;

/** Starts the calibration; `accept` leaves everything after the reply to the test. */
async function start({ silent = false } = {}) {
  if (silent) vi.spyOn(protocol, "startCalibration").mockResolvedValue({ success: true, resultCode: 0, message: "OK" });
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  const { result } = renderHook(() => useCalibrationEngine(), { wrapper: IntlWrapper });
  await act(async () => {
    const started = result.current.startCalibration("airspeed", result.current.setAirspeed, 1);
    await vi.advanceTimersByTimeAsync(1);
    await started;
  });
  return result;
}
const say = (...texts: string[]) => act(async () => { for (const text of texts) protocol.emitStatusText(6, text); });

beforeEach(() => {
  vi.useFakeTimers();
  toast.mockClear();
  protocol = new MockProtocol("ardupilot-plane");
});
afterEach(async () => {
  await protocol.disconnect();
  selectTestProtocol(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("airspeed calibration on ArduPilot", () => {
  it("runs past the barometer's message and ends on the sensor's", async () => {
    const result = await start();
    expect(result.current.airspeed.status).toBe("in_progress");
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(result.current.airspeed).toMatchObject({ status: "success", message: "Airspeed 1 calibrated" });
  });

  it("is not a success because time passed", async () => {
    const result = await start({ silent: true });
    await say("Updating barometer calibration", "Barometer calibration complete", "Airspeed 1 calibration started");
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(result.current.airspeed.status).toBe("in_progress");
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(result.current.airspeed.status).toBe("error");
  });

  it("waits for every sensor and fails when one of them did", async () => {
    const result = await start({ silent: true });
    await say("Airspeed 1 calibration started", "Airspeed 2 calibration started", "Airspeed 1 unhealthy");
    expect(result.current.airspeed.status).toBe("in_progress");
    await say("Airspeed 2 calibrated, offset =   12");
    expect(result.current.airspeed).toMatchObject({ status: "error", message: "Airspeed 1 unhealthy" });
  });
});
