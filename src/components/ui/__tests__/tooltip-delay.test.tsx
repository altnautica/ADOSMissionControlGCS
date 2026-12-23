/**
 * An overlay with an open delay appears only after the pointer rests on its
 * trigger, and a click on the trigger closes it or calls it off.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "../tooltip";

const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const overlay = () => screen.queryByRole("tooltip");

function setup() {
  const view = render(
    <Tooltip content="Status card" openDelayMs={500} closeOnTriggerClick>
      <button type="button" onClick={(e) => e.stopPropagation()}>Alpha</button>
    </Tooltip>,
  );
  const button = screen.getByRole("button", { name: "Alpha" });
  return { ...view, button, trigger: button.parentElement! };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("delayed tooltip", () => {
  it("opens once the pointer has rested, not while it passes over", () => {
    const { trigger } = setup();
    fireEvent.mouseEnter(trigger);
    pass(499);
    expect(overlay()).toBeNull();
    pass(1);
    expect(overlay()).not.toBeNull();
  });

  it.each<[string, (el: { trigger: HTMLElement; button: HTMLElement; unmount: () => void }) => void]>([
    ["leaving", ({ trigger }) => fireEvent.mouseLeave(trigger)],
    ["blur", ({ button }) => fireEvent.blur(button)],
    ["a click", ({ button }) => fireEvent.click(button)],
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["unmounting", ({ unmount }) => unmount()],
  ])("%s calls off a pending open", (_name, cancel) => {
    const el = setup();
    fireEvent.mouseEnter(el.trigger);
    pass(300);
    cancel(el);
    pass(2000);
    expect(overlay()).toBeNull();
  });

  it("a click closes an open overlay, also from a button that stops the click", () => {
    const { trigger, button } = setup();
    fireEvent.mouseEnter(trigger);
    pass(500);
    fireEvent.click(button);
    expect(overlay()).toBeNull();
  });
});
