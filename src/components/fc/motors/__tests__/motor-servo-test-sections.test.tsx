/**
 * Bench-test controls report what the FC did and drive the output the operator
 * picked: a motor is spun by its own position in the test order, a refused
 * test or servo command is said out loud, servo rows keep the FC's own output
 * numbers, and a slider drag does not flood the acknowledged command queue.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { IntlWrapper, renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { CommandResult, DroneProtocol } from "@/lib/protocol/types";

const toast = vi.fn();
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

import { motorTestPlan } from "../motor-test-plan";
import { MotorTestSection } from "../MotorTestSection";
import { ServoTestSection } from "../ServoTestSection";
import { ServoCommandCoalescer } from "../servo-command-coalescer";

const ok = async (): Promise<CommandResult> => ({ success: true, resultCode: 0, message: "ok" });
const refused = async (): Promise<CommandResult> => ({ success: false, resultCode: 4, message: "Command failed" });

const FRAME = new Map([["FRAME_CLASS", 1], ["FRAME_TYPE", 1]]);
const QUAD_X = motorTestPlan({ vehicleClass: "copter", vehicleType: 2 }, FRAME);

function showMotors(motorTest: DroneProtocol["motorTest"], plan = QUAD_X) {
  const protocol = { motorTest } as Partial<DroneProtocol> as DroneProtocol;
  renderWithIntl(<MotorTestSection protocol={protocol} plan={plan} isHardBlocked={false} hardBlockMessage="" />);
}
function allow() {
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByRole("checkbox"));
}
function pick(name: string) {
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name }));
}
const start = () => screen.getByRole("button", { name: "Start test" }) as HTMLButtonElement;

beforeEach(() => toast.mockClear());

describe("MotorTestSection", () => {
  it("sends the position that spins the motor it names, for the test and for Stop", async () => {
    const motorTest = vi.fn(ok);
    showMotors(motorTest);
    allow();
    pick("Motor 2 (rear left)");
    fireEvent.click(start());
    await waitFor(() => expect(motorTest).toHaveBeenCalledWith(3, 5, 3));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Motor 2 (rear left): test started", "info"));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(motorTest).toHaveBeenLastCalledWith(3, 0, 1);
  });

  it("reports a refused test as not run", async () => {
    showMotors(vi.fn(refused));
    allow();
    fireEvent.click(start());
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Motor 1 (front right): the test did not run. Command failed", "error"));
  });

  it("needs the props-off check and caps throttle", () => {
    showMotors(vi.fn(ok));
    fireEvent.click(screen.getByRole("switch"));
    expect(start().disabled).toBe(true);
    expect((screen.getAllByRole("slider")[0] as HTMLInputElement).max).toBe("20");
  });

  it("locks the choice while a test runs, and keeps Stop when the safety toggle goes off", async () => {
    const motorTest = vi.fn(ok);
    showMotors(motorTest);
    allow();
    fireEvent.click(start());
    await waitFor(() => expect(motorTest).toHaveBeenCalledWith(1, 5, 3));
    expect((screen.getByRole("combobox") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(motorTest).toHaveBeenLastCalledWith(1, 0, 1);
  });

  it("keeps what was confirmed while the vehicle arms itself for the test, and clears it on any other arming", async () => {
    vi.useFakeTimers();
    try {
      const protocol = { motorTest: vi.fn(ok) } as Partial<DroneProtocol> as DroneProtocol;
      const card = (armed: boolean) => (
        <IntlWrapper><MotorTestSection protocol={protocol} plan={QUAD_X} isHardBlocked={armed} hardBlockMessage="Armed" /></IntlWrapper>
      );
      const { rerender } = render(card(false));
      allow();
      await act(async () => { fireEvent.click(start()); });
      rerender(card(true));
      expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(true);
      expect(start().disabled).toBe(true);
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      rerender(card(false));
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      expect(start().disabled).toBe(false);

      rerender(card(true));
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(screen.getByText("Armed")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says that positions are not motor numbers while the frame is unknown", () => {
    showMotors(vi.fn(ok), motorTestPlan({ vehicleClass: "copter", vehicleType: 2 }, null));
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByText(/not motor numbers/)).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toContain("Test position 2");
  });

  it("offers no control where the firmware has no such test", () => {
    showMotors(vi.fn(ok), { kind: "unsupported", targets: [] });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("This firmware has no motor test from here.")).toBeTruthy();
  });
});

describe("ServoTestSection", () => {
  function show(setServo: DroneProtocol["setServo"], outputs: number[]) {
    const protocol = { setServo } as Partial<DroneProtocol> as DroneProtocol;
    renderWithIntl(<ServoTestSection protocol={protocol} isHardBlocked={false} hardBlockMessage="" outputs={outputs} />);
    fireEvent.click(screen.getByRole("switch"));
  }

  it("drives the output of the row it is on, up to output 32", () => {
    const setServo = vi.fn(ok);
    show(setServo, [1, 4, 20]);
    expect(screen.queryByLabelText("Servo 3 PWM")).toBeNull();
    fireEvent.change(screen.getByLabelText("Servo 20 PWM"), { target: { value: "1600" } });
    expect(setServo).toHaveBeenCalledWith(20, 1600);
    expect(screen.getByText("1600 µs")).toBeTruthy();
  });

  it("tells of a refusal once in a drag, and again in the next", async () => {
    vi.useFakeTimers();
    try {
      show(vi.fn(refused), [4]);
      const slider = screen.getByLabelText("Servo 4 PWM");
      fireEvent.pointerDown(slider);
      for (const value of ["1600", "1700", "1800"]) {
        fireEvent.change(slider, { target: { value } });
        await vi.advanceTimersByTimeAsync(150);
      }
      expect(toast.mock.calls).toEqual([["Output 4 did not move. Command failed", "error"]]);
      fireEvent.pointerDown(slider);
      fireEvent.change(slider, { target: { value: "1500" } });
      await vi.advanceTimersByTimeAsync(150);
      expect(toast).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ServoCommandCoalescer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps one command in flight and sends only the latest value", async () => {
    const setServo = vi.fn(ok);
    const onRefused = vi.fn();
    const sender = new ServoCommandCoalescer(setServo, onRefused, 100);
    for (let pwm = 1500; pwm <= 1590; pwm += 10) sender.request(4, pwm);
    expect(setServo).toHaveBeenCalledTimes(1);
    expect(setServo).toHaveBeenLastCalledWith(4, 1500);
    await vi.advanceTimersByTimeAsync(100);
    expect(setServo).toHaveBeenCalledTimes(2);
    expect(setServo).toHaveBeenLastCalledWith(4, 1590);
    await vi.advanceTimersByTimeAsync(500);
    expect(setServo).toHaveBeenCalledTimes(2);
    expect(onRefused).not.toHaveBeenCalled();
  });
});
