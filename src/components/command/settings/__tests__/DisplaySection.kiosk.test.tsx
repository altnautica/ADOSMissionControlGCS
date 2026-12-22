/**
 * @module command/settings/DisplaySection.kiosk.test
 * @description The kiosk switch writes the key the kiosk service reads. The
 * running kiosk turns itself off from that key, but a kiosk that is off has no
 * service watching it, so turning it on also goes through the node's display
 * route, which starts it.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { editAndSave, renderSettingsPage } from "../../../../../tests/helpers/settings-form";

vi.mock("@/components/hardware/LocalDisplayCard", () => ({ LocalDisplayCard: () => null }));
const setDisplay = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/api/ground-station-api", () => ({ groundStationApiFromAgent: () => ({ setDisplay }) }));
vi.mock("../use-node-direct-agent", () => ({
  useNodeDirectAgent: () => ({ agentUrl: "http://gs.local:8080", apiKey: "k", client: null }),
}));

import { DisplaySection } from "../DisplaySection";

afterEach(() => {
  cleanup();
  setDisplay.mockClear();
});

function renderKiosk(kiosk: Record<string, unknown>) {
  const setValue = vi.fn(async () => true);
  renderSettingsPage(<DisplaySection nodeDeviceId="gs-1" relayReach={null} />, {
    config: { ground_station: { kiosk } },
    setValue,
  });
  return setValue;
}

describe("DisplaySection kiosk", () => {
  it("starts the kiosk through the display route and reads the key back", async () => {
    const setValue = renderKiosk({ enabled: false, resolution: "auto", target_url: null });
    fireEvent.click(screen.getByRole("switch", { name: "Show the kiosk" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("ground_station.kiosk.enabled", "true"));
    expect(setDisplay).toHaveBeenCalledWith({ kiosk_enabled: true });
  });

  it("turns the kiosk off with the config key alone", async () => {
    const setValue = renderKiosk({ enabled: true });
    fireEvent.click(screen.getByRole("switch", { name: "Show the kiosk" }));
    await waitFor(() => expect(setValue).toHaveBeenCalledWith("ground_station.kiosk.enabled", "false"));
    expect(setDisplay).not.toHaveBeenCalled();
  });

  it("saves a page address, and refuses one that is not a web address", async () => {
    const setValue = renderKiosk({ enabled: true, target_url: null });
    editAndSave("Kiosk page", "console");
    expect(setValue).not.toHaveBeenCalled();
    editAndSave("Kiosk page", "http://wall.local/board");
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith("ground_station.kiosk.target_url", "http://wall.local/board"),
    );
  });
});
