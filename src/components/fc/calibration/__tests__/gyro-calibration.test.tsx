/**
 * @license GPL-3.0-only
 *
 * ArduPilot calibrates its gyros before it answers the command and says
 * nothing else, so the answer is what ends the step.
 */

import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol } from "../../../../../tests/helpers/selected-drone";
import { MockProtocol } from "@/mock/mock-protocol";
import type { CommandResult } from "@/lib/protocol/types";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/use-armed-lock", () => ({ useArmedLock: () => ({ isHardBlocked: false, hardBlockMessage: "" }) }));

import { useCalibrationEngine } from "../useCalibrationEngine";

afterEach(() => selectTestProtocol(null));

it("is running until the vehicle answers, and done when it did", async () => {
  const protocol = new MockProtocol("ardupilot-copter");
  const answer = Promise.withResolvers<CommandResult>();
  vi.spyOn(protocol, "startCalibration").mockReturnValue(answer.promise);
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  const { result } = renderHook(() => useCalibrationEngine(), { wrapper: IntlWrapper });
  await act(async () => { void result.current.startCalibration("gyro", result.current.setGyro, 1); });
  expect(result.current.gyro.status).toBe("in_progress");
  await act(async () => answer.resolve({ success: true, resultCode: 0, message: "OK" }));
  expect(result.current.gyro).toMatchObject({ status: "success", message: "Gyro calibration complete" });
  await protocol.disconnect();
});
