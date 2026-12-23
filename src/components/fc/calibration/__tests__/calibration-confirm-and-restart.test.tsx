/**
 * The accelerometer steps can be confirmed from the keyboard without taking
 * Tab and Escape away from the operator, and a reboot sent from a calibration
 * settles what was waiting for one.
 * @license GPL-3.0-only
 */

import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IntlWrapper } from "../../../../../tests/helpers/intl-wrapper";
import { selectTestProtocol, TEST_DRONE_ID } from "../../../../../tests/helpers/selected-drone";
import messages from "../../../../../locales/en.json";
import { watchVehicleRestarts } from "@/lib/fc/vehicle-restart";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDroneStore } from "@/stores/drone-store";
import { paramRecordsOf, useParamSafetyStore } from "@/stores/param-safety-store";
import { INITIAL_STATE } from "../calibration-types";
import { PX4CalibrationsSection } from "../PX4CalibrationsSection";
import { useCalibrationEngine } from "../useCalibrationEngine";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

let protocol: MockProtocol;
beforeEach(() => {
  protocol = new MockProtocol("px4");
  selectTestProtocol(protocol, { vehicleInfo: protocol.getVehicleInfo() });
  useDroneStore.setState({ armState: "disarmed", connectionState: "connected" });
});
afterEach(() => {
  cleanup();
  selectTestProtocol(null);
  useParamSafetyStore.setState(useParamSafetyStore.getInitialState(), true);
  useDroneStore.setState({ armState: "unknown", connectionState: "disconnected" });
});

describe("confirming an accelerometer position", () => {
  it("takes Space and Enter, and leaves every other key and every control alone", async () => {
    const confirm = vi.spyOn(protocol, "confirmAccelCalPos");
    const { result } = renderHook(() => useCalibrationEngine(), { wrapper: IntlWrapper });
    const wait = () => act(async () => result.current.setAccel({ ...INITIAL_STATE, status: "in_progress", waitingForConfirm: true, accelCalPosition: 2 }));
    await wait();
    for (const key of ["Tab", "Escape", "a"]) fireEvent.keyDown(document.body, { key });
    const button = document.body.appendChild(document.createElement("button"));
    fireEvent.keyDown(button, { key: "Enter" });
    button.remove();
    expect(confirm).not.toHaveBeenCalled();
    for (const key of [" ", "Enter"]) {
      fireEvent.keyDown(document.body, { key });
      expect(confirm).toHaveBeenLastCalledWith(2);
      await wait();
    }
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});

describe("rebooting after a calibration", () => {
  it("clears what waited for a restart once the vehicle is back", async () => {
    useParamSafetyStore.getState().trackRebootParam(TEST_DRONE_ID, "SENS_BOARD_ROT");
    const none = () => {};
    render(
      <PX4CalibrationsSection
        px4QuickLevel={{ ...INITIAL_STATE, status: "success", needsReboot: true }}
        px4GnssMagCal={INITIAL_STATE}
        startPx4QuickLevel={none}
        startPx4GnssMagCal={none}
        cancelCalibration={none}
        setPx4QuickLevel={none}
      />,
      { wrapper: IntlWrapper },
    );
    fireEvent.click(screen.getByRole("button", { name: messages.droneDetail.rebootFc }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Reboot" })); });
    watchVehicleRestarts(TEST_DRONE_ID, protocol)();
    expect([...paramRecordsOf(useParamSafetyStore.getState(), TEST_DRONE_ID).rebootRequired]).toEqual([]);
  });
});
