/**
 * @license GPL-3.0-only
 *
 * An extension's confirmation names what approving it does, and on the flight
 * screen it leaves the top bar uncovered, so STOP takes the first press.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { useFlightSheetStore } from "@/components/cockpit/flight/flight-sheet";
import {
  PLUGIN_CONFIRM_ARM_DELAY_MS,
  requestPluginConfirm,
  type PluginConfirmAction,
} from "@/lib/plugins/confirm";
import { useFlightScreenStore } from "@/stores/flight-screen-store";
import { PluginConfirmHost } from "../PluginConfirmHost";

function ask(action: PluginConfirmAction) {
  return requestPluginConfirm({
    pluginId: "com.example.a",
    action,
    targetName: "Drone 1",
    targetId: "d1",
    title: "Plugin command",
    body: "wants to send",
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  useFlightScreenStore.setState({ mounted: 0 });
  useFlightSheetStore.setState({ open: null });
  vi.useRealTimers();
});

describe("extension confirmation", () => {
  it.each<[PluginConfirmAction, string]>([
    ["command", "Send command"],
    ["mission_write", "Write mission"],
    ["follow_target", "Change target"],
  ])("a %s request is approved with %s", async (action, label) => {
    renderWithIntl(<PluginConfirmHost />);
    let answer!: Promise<string>;
    await act(async () => { answer = ask(action); });
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    act(() => void vi.advanceTimersByTime(PLUGIN_CONFIRM_ARM_DELAY_MS));
    fireEvent.click(screen.getByRole("button", { name: label }));
    await expect(answer).resolves.toBe("approved");
  });

  it("covers only the area below the top bar on the flight screen", async () => {
    const onStop = vi.fn();
    renderWithIntl(
      <>
        <div data-testid="flight-screen">
          <button type="button" onClick={onStop}>STOP</button>
        </div>
        <PluginConfirmHost />
      </>,
    );
    useFlightSheetStore.setState({ open: "mode" });
    await act(async () => { void ask("command"); });

    const overlay = screen.getByRole("dialog").parentElement as HTMLElement;
    expect(screen.getByTestId("flight-screen").contains(overlay)).toBe(true);
    expect(overlay.style.position).toBe("absolute");
    expect(overlay.style.top).toBe("var(--fs-bar-b, 0px)");
    expect(overlay.className).not.toContain("fixed");
    expect(useFlightSheetStore.getState().open).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "STOP" }));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("moves below the top bar when a flight screen opens under a waiting request", async () => {
    const view = renderWithIntl(<PluginConfirmHost />);
    await act(async () => { void ask("command"); });
    expect(screen.getByRole("dialog").parentElement?.className).toContain("fixed");
    const root = document.createElement("div");
    root.dataset.testid = "flight-screen";
    document.body.append(root);
    act(() => useFlightScreenStore.getState().enter());
    expect(root.contains(screen.getByRole("dialog"))).toBe(true);
    view.unmount();
    root.remove();
  });
});
