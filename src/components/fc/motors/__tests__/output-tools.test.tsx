/**
 * @license GPL-3.0-only
 *
 * The bench tests only offer outputs that were read and are servos: driving a
 * general purpose pin could switch a relay or fire a camera.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { DroneProtocol } from "@/lib/protocol/types";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";

vi.mock("@/hooks/use-board-id", () => ({ useBoardId: () => null }));

import { OutputTools, repeatedMotors } from "../OutputTools";

const show = (params: [string, number][]) =>
  renderWithIntl(<OutputTools values={new Map(params)} dirty={new Set()} set={() => {}} />);

beforeEach(() => {
  const protocol = { isConnected: true } as Partial<DroneProtocol> as DroneProtocol;
  useDroneManager.setState({
    drones: new Map([["d1", { id: "d1", name: "d1", protocol } as Partial<ManagedDrone> as ManagedDrone]]),
    selectedDroneId: "d1",
  });
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
});

describe("OutputTools", () => {
  it("tests neither a general purpose pin nor an output that was not read", () => {
    show([["SERVO1_FUNCTION", 4], ["SERVO2_FUNCTION", -1], ["SERVO4_FUNCTION", 19]]);
    fireEvent.click(screen.getByRole("switch", { name: /servo test/i }));
    expect(screen.getAllByRole("slider").map((s) => s.getAttribute("aria-label"))).toEqual(["Servo 1 PWM", "Servo 4 PWM"]);
  });

  it("names the outputs that share a motor", () => {
    show([["SERVO1_FUNCTION", 33], ["SERVO5_FUNCTION", 33]]);
    expect(screen.getByText(/Motor 1.*1, 5/)).toBeTruthy();
  });
});

describe("repeatedMotors", () => {
  it("ignores functions that several outputs may share", () => {
    expect(repeatedMotors(new Map([[1, 4], [2, 4], [3, 34], [4, 34], [5, 0], [6, 0]]))).toEqual([[34, [3, 4]]]);
  });
});
