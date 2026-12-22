/**
 * A raw CAN frame is refused unless the vehicle is known to be disarmed, also
 * when it arms while the confirmation is open, and the first frame of each
 * session asks.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../../../tests/helpers/intl-wrapper";
import messages from "../../../../../../locales/en.json";
import { useDroneStore } from "@/stores/drone-store";
import { ManualFrameInjectCard } from "../ManualFrameInjectCard";

const text = messages.canConfig.testUtilities.inject;

function renderCard() {
  const send = vi.fn(async () => {});
  const transport = { send };
  const view = renderWithIntl(<ManualFrameInjectCard transport={transport} />);
  fireEvent.change(screen.getByLabelText(text.canId), { target: { value: "0x18000000" } });
  fireEvent.change(screen.getByLabelText(text.data), { target: { value: "0011223344556677" } });
  return { send, transport, view };
}

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
    await vi.advanceTimersByTimeAsync(200);
  });

beforeEach(() => {
  vi.useFakeTimers();
  useDroneStore.setState({ connectionState: "connected", armState: "disarmed" });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ManualFrameInjectCard", () => {
  it.each(["armed", "unknown"] as const)("cannot send while the arm state is %s", (armState) => {
    useDroneStore.setState({ armState });
    renderCard();
    expect(screen.getByRole("button", { name: text.button })).toBeDisabled();
    expect(screen.getByTestId("inject-armed")).not.toBeEmptyDOMElement();
  });

  it("refuses the frame when the vehicle arms while the confirmation is open", async () => {
    const { send } = renderCard();
    await press(text.button);
    act(() => useDroneStore.setState({ armState: "armed" }));
    await press(text.confirmSend);
    expect(send).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("confirms the first frame of a session only, and asks again on a new one", async () => {
    const { send, view } = renderCard();
    await press(text.button);
    expect(send).not.toHaveBeenCalled();
    await press(text.confirmSend);
    expect(send).toHaveBeenCalledTimes(1);

    await press(text.button);
    expect(send).toHaveBeenCalledTimes(2);

    const next = { send: vi.fn(async () => {}) };
    view.rerender(<ManualFrameInjectCard transport={next} />);
    await press(text.button);
    expect(next.send).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
