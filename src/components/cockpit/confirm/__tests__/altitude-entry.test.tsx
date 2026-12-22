/**
 * @license GPL-3.0-only
 *
 * The take-off altitude on the confirm sheet is commanded as typed, and an
 * entry that is blank or out of range cannot be confirmed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import { useInputStore } from "@/stores/input-store";
import type { ConfirmPolicy } from "@/lib/skills/types";
import { ConfirmSheet } from "../ConfirmSheet";

const POLICY: ConfirmPolicy = {
  title: "Take off",
  message: "Climb",
  confirmLabel: "Hold to take off",
  variant: "danger",
  gesture: "hold",
  holdMs: 500,
  altitude: { defaultM: 3, minM: 1, maxM: 120, stepM: 1 },
};

function open(policy: ConfirmPolicy = POLICY) {
  const onResolve = vi.fn();
  renderWithIntl(<ConfirmSheet policy={policy} droneId="d1" onResolve={onResolve} />);
  const input = screen.getByRole("spinbutton") as HTMLInputElement;
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  const holdEnter = () => {
    fireEvent.keyDown(window, { key: "Enter" });
    act(() => void vi.advanceTimersByTime(600));
    fireEvent.keyUp(window, { key: "Enter" });
  };
  return { onResolve, input, type, holdEnter };
}

beforeEach(() => {
  vi.useFakeTimers();
  useInputStore.setState({ buttons: [] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("take-off altitude entry", () => {
  it("clearing 3 and typing 5 commands 5 m", () => {
    const { onResolve, input, type, holdEnter } = open();
    type("");
    expect(input.value).toBe("");
    type("5");
    holdEnter();
    expect(onResolve).toHaveBeenCalledWith(true, { altitudeM: 5 });
  });

  it.each(["", "0", "121"])("an entry of %j cannot be confirmed", (value) => {
    const { onResolve, type, holdEnter } = open();
    type(value);
    expect(screen.getByRole("button", { name: "Hold to take off" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain("between 1 and 120 m");
    holdEnter();
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("an entry made invalid during a hold cancels the hold", () => {
    const { onResolve, type } = open();
    fireEvent.keyDown(window, { key: "Enter" });
    act(() => void vi.advanceTimersByTime(300));
    type("");
    act(() => void vi.advanceTimersByTime(1000));
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("the step buttons change the commanded altitude", () => {
    const { onResolve, input, holdEnter } = open();
    const buttons = screen.getAllByRole("button");
    fireEvent.click(buttons[buttons.indexOf(input.previousElementSibling as HTMLElement)]);
    expect(input.value).toBe("2");
    holdEnter();
    expect(onResolve).toHaveBeenCalledWith(true, { altitudeM: 2 });
  });
});
