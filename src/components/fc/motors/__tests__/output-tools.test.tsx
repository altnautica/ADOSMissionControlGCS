/**
 * @license GPL-3.0-only
 *
 * The bench tests offer what the vehicle in front of them will do: the servo
 * test only outputs the firmware moves on command, the motor test the motors
 * of the frame the vehicle has.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import messages from "../../../../../locales/en.json";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { MockFirmware } from "@/mock/mock-firmware";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";

vi.mock("@/hooks/use-board-id", () => ({ useBoardId: () => null }));
vi.mock("@/hooks/use-armed-lock", () => ({ useArmedLock: () => ({ isHardBlocked: false, hardBlockMessage: "" }) }));

import { OutputTools, repeatedMotors } from "../OutputTools";

/** The outputs page over a demo vehicle, with `staged` on top of what it holds. */
async function show(firmware: MockFirmware, staged: Record<string, number> = {}) {
  const protocol = new MockProtocol(firmware);
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "d1", protocol, vehicleInfo: protocol.getVehicleInfo() } as never]]),
    selectedDroneId: "d1",
  });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
  const held = (await protocol.getAllParameters()).filter((p) => p.name.startsWith("SERVO")).map((p) => [p.name, p.value] as const);
  renderWithIntl(<OutputTools values={new Map([...held, ...Object.entries(staged)])} dirty={new Set()} set={() => {}} />);
  await act(async () => {});
  return protocol;
}

afterEach(() => {
  cleanup();
  useParamSafetyStore.setState(useParamSafetyStore.getInitialState(), true);
  useDroneManager.setState({ drones: new Map(), selectedDroneId: null });
});

describe("OutputTools", () => {
  it("offers every output the vehicle moves on command, and it moves each of them", async () => {
    const protocol = await show("ardupilot-copter");
    fireEvent.click(screen.getByRole("switch", { name: /servo test/i }));
    const offered = screen.getAllByRole("slider").map((s) => Number(/\d+/.exec(s.getAttribute("aria-label")!)![0]));
    // Outputs 1 to 4 drive motors and 10 a winch; 9 is a gripper.
    expect(offered).toEqual([5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16]);
    for (const n of offered) expect((await protocol.setServo(n, 1500)).success, `output ${n}`).toBe(true);
    expect((await protocol.setServo(1, 1500)).success).toBe(false);
  });

  it("goes by the function the vehicle holds, not by a staged one", async () => {
    await show("ardupilot-copter", { SERVO1_FUNCTION: 0 });
    fireEvent.click(screen.getByRole("switch", { name: /servo test/i }));
    expect(screen.queryByLabelText("Servo 1 PWM")).toBeNull();
  });

  it("names the motors of the frame the vehicle has", async () => {
    await show("ardupilot-copter");
    fireEvent.click(screen.getByRole("switch", { name: /motor test/i }));
    fireEvent.click(screen.getByRole("combobox", { name: /motor/i }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Motor 1 (front right)", "Motor 2 (rear left)", "Motor 3 (front left)", "Motor 4 (rear right)",
    ]);
  });

  it("has no motor test on a plane without lift motors", async () => {
    await show("ardupilot-plane");
    expect(screen.queryByText("Motor test")).toBeNull();
  });

  it("warns while a new lift motor layout waits for a restart", async () => {
    await show("ardupilot-plane-vtol");
    const note = messages.fcPanels.motorTestSection.frameWaits;
    fireEvent.click(screen.getByRole("switch", { name: /motor test/i }));
    expect(screen.queryByText(note)).toBeNull();
    act(() => useParamSafetyStore.getState().trackRebootParam("d1", "Q_FRAME_TYPE"));
    expect(screen.getByText(note)).toBeTruthy();
  });

  it("names the outputs that share a motor", async () => {
    await show("ardupilot-copter", { SERVO5_FUNCTION: 33 });
    expect(screen.getByText(/Motor 1.*1, 5/)).toBeTruthy();
  });
});

describe("repeatedMotors", () => {
  it("ignores functions that several outputs may share", () => {
    expect(repeatedMotors(new Map([[1, 4], [2, 4], [3, 34], [4, 34], [5, 0], [6, 0]]))).toEqual([[34, [3, 4]]]);
  });
});
