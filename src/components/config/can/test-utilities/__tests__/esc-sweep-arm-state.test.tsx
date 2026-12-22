/**
 * An ESC sweep never starts, and never continues, unless the vehicle is known
 * to be disarmed: an arm state that is unknown counts as armed.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../../tests/helpers/intl-wrapper";
import messages from "../../../../../../locales/en.json";
import { useDroneStore } from "@/stores/drone-store";
import { EscSweepCard } from "../EscSweepCard";

const text = messages.canConfig.testUtilities.escSweep;
const ZERO = new Array(8).fill(0);

beforeEach(() => {
  vi.useFakeTimers();
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function confirmSweep() {
  fireEvent.click(screen.getByTestId("esc-sweep-trigger"));
  const confirm = screen.getAllByRole("button", { name: text.safetyConfirm }).at(-1)!;
  return () => act(async () => {
    fireEvent.click(confirm);
    await vi.advanceTimersByTimeAsync(100);
  });
}

describe("EscSweepCard arm state", () => {
  it.each(["armed", "unknown"] as const)("refuses when the arm state turns %s before the confirm", async (armState) => {
    const sendEscRawCommand = vi.fn(async () => {});
    renderWithIntl(<EscSweepCard client={{ sendEscRawCommand }} />);
    const run = await confirmSweep();
    act(() => useDroneStore.setState({ armState }));
    await run();
    expect(sendEscRawCommand).not.toHaveBeenCalled();
    expect(screen.getByTestId("esc-sweep-error")).not.toBeEmptyDOMElement();
  });

  it("stops a running sweep and sends zeros when the arm state is lost", async () => {
    const sendEscRawCommand = vi.fn(async (_cmd: number[]) => {});
    renderWithIntl(<EscSweepCard client={{ sendEscRawCommand }} />);
    fireEvent.change(screen.getByLabelText(text.pwmFrom), { target: { value: "1500" } });
    const run = await confirmSweep();
    await run();
    expect(sendEscRawCommand.mock.lastCall![0]).not.toEqual(ZERO);

    await act(async () => {
      useDroneStore.setState({ armState: "unknown" });
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(sendEscRawCommand.mock.lastCall![0]).toEqual(ZERO);
    const sent = sendEscRawCommand.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(sendEscRawCommand).toHaveBeenCalledTimes(sent);
  });
});
