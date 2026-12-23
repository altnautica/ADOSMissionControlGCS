/**
 * @module hardware/local-display-renderer-gate.test
 * @description `ground_station.display.type` is boot-critical: the display
 * service starts on it, so a renderer that is not attached takes the on-box
 * screen dark at the next start, and that screen is how an operator recovers a
 * node whose network is down. A renderer the node does not report cannot be
 * picked, and any change reaches the agent only after a confirmation.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderSettingsPage } from "../../../../tests/helpers/settings-form";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { LocalDisplayCard } from "../LocalDisplayCard";

const initial = useAgentCapabilitiesStore.getState();

/** A ground station with this panel bound and this renderer stored. */
function show(panel: "spi-lcd" | "hdmi" | "none", stored: string) {
  useAgentCapabilitiesStore.setState({
    byDevice: { "gs-1": { loaded: true, display: { type: panel } } as never },
  });
  const setValue = vi.fn(async () => true);
  renderSettingsPage(<LocalDisplayCard nodeDeviceId="gs-1" />, {
    config: { ground_station: { display: { type: stored } } },
    setValue,
  });
  fireEvent.click(screen.getByRole("combobox", { name: "Screen to use" }));
  return setValue;
}

afterEach(() => {
  cleanup();
  useAgentCapabilitiesStore.setState(initial, true);
});

describe("local display renderer gate", () => {
  it("does not take a renderer the node does not report", () => {
    const setValue = show("spi-lcd", "lcd");
    const absent = screen.getByRole("option", { name: /^HDMI/ });
    expect(absent).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: /^LCD/ })).not.toHaveAttribute("aria-disabled", "true");
    fireEvent.click(absent);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(setValue).not.toHaveBeenCalled();
  });

  it("holds a change behind a confirmation", async () => {
    const setValue = show("hdmi", "hdmi");
    fireEvent.click(screen.getByRole("option", { name: "None" }));
    expect(setValue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Change it" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("ground_station.display.type", "none"));
  });

  it("writes nothing when the confirmation is dismissed", () => {
    const setValue = show("hdmi", "hdmi");
    fireEvent.click(screen.getByRole("option", { name: "None" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setValue).not.toHaveBeenCalled();
  });

  it("goes back to Automatic on a node set to None that reports no panel", async () => {
    const setValue = show("none", "none");
    fireEvent.click(screen.getByRole("option", { name: "Automatic" }));
    fireEvent.click(screen.getByRole("button", { name: "Change it" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("ground_station.display.type", "auto"));
  });
});
