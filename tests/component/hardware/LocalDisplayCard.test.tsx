/**
 * @module LocalDisplayCard.test
 * @description Verifies the extended local-display card: pill colors,
 * theme pill, last-touch row, active-page row, and the calibrate
 * button. Also exercises the agent-client invocation on calibrate.
 *
 * @license GPL-3.0-only
 */

import type { ReactElement } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderSettingsPage } from "../../helpers/settings-form";
import messages from "../../../locales/en.json";

const mockClient = {
  startDisplayCalibration: vi.fn().mockResolvedValue({ ok: true }),
};

vi.mock("@/stores/agent-connection", () => ({
  useAgentConnectionStore: (sel: (s: unknown) => unknown) =>
    sel({
      agentUrl: "http://gs-node.local:8080",
      apiKey: null,
      client: mockClient,
      nodeDeviceId: "gs-1",
    }),
}));

const toastFn = vi.fn();
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: toastFn }),
}));

import { LocalDisplayCard } from "@/components/hardware/LocalDisplayCard";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";

const show = (card: ReactElement) =>
  renderSettingsPage(card, { config: { ground_station: { display: { type: "auto" } } } });

const initial = useAgentCapabilitiesStore.getState();

/** File a reading under this card's node, the way a status report does. */
const report = (fields: Record<string, unknown>) =>
  useAgentCapabilitiesStore.setState({ byDevice: { "gs-1": { ...initial, loaded: true, ...fields } as never } });

beforeEach(() => {
  toastFn.mockClear();
  mockClient.startDisplayCalibration.mockClear();
  useAgentCapabilitiesStore.setState({ ...initial, loaded: true }, true);
});

afterEach(() => {
  useAgentCapabilitiesStore.setState(initial, true);
});

describe("LocalDisplayCard", () => {
  it("says no display is reported when neither display nor displayType is", () => {
    report({
      display: { type: "none" },
      displayType: undefined,
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    expect(screen.getByText("This node reports no display of its own.")).toBeDefined();
    // The picker stays, so a node set to None can go back to Automatic.
    expect(screen.getByRole("combobox", { name: "Screen to use" })).toBeTruthy();
  });

  it("shows the green calibrated pill when touch is calibrated", () => {
    report({
      display: {
        type: "spi-lcd",
        controller: "ili9486",
        resolution: "480x320",
        rotation: 90,
        hasTouch: true,
        touchCalibrated: true,
      },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    const pill = screen.getByText("Calibrated");
    expect(pill).toBeDefined();
    expect(pill.innerHTML).toContain("status-success");
  });

  it("shows the amber not-calibrated pill when hasTouch but not calibrated", () => {
    report({
      display: {
        type: "spi-lcd",
        hasTouch: true,
        touchCalibrated: false,
      },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    const pill = screen.getByText("Not calibrated");
    expect(pill).toBeDefined();
    expect(pill.className).toMatch(/text-status-warning/);
  });

  it("shows the gray no-touch pill when the panel has no touch", () => {
    report({
      display: {
        type: "spi-lcd",
        hasTouch: false,
      },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    expect(screen.getByText(messages.hardware.localDisplay.touchDisabled)).toBeDefined();
    expect(screen.queryByText("Calibrated")).toBeNull();
    expect(screen.queryByText("Not calibrated")).toBeNull();
  });

  it("renders the theme pill from uiTheme", () => {
    report({
      uiTheme: "light",
      display: { type: "spi-lcd", hasTouch: true, touchCalibrated: true },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    expect(screen.getByText("Light")).toBeDefined();
  });

  it("renders the last-touch and active-page rows when present", () => {
    const ts = Date.now() - 3_000;
    report({
      display: {
        type: "spi-lcd",
        hasTouch: true,
        touchCalibrated: true,
        lastTouchAt: ts,
        activePage: "dashboard",
      },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    expect(screen.getByText(/3s ago/)).toBeDefined();
    expect(screen.getByText("dashboard")).toBeDefined();
  });

  it("hides last-touch row when lastTouchAt is undefined", () => {
    report({
      display: { type: "spi-lcd", hasTouch: true, touchCalibrated: true },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    expect(screen.queryByText(/Last touch/)).toBeNull();
  });

  it("fires startDisplayCalibration when the calibrate button is clicked", async () => {
    report({
      display: { type: "spi-lcd", hasTouch: true, touchCalibrated: false },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    fireEvent.click(screen.getByText("Calibrate touch"));
    await waitFor(() => {
      expect(mockClient.startDisplayCalibration).toHaveBeenCalledTimes(1);
    });
    expect(toastFn).toHaveBeenCalledWith(
      "Calibration started — tap each crosshair shown on the device LCD.",
      "info",
    );
  });

  it("does not show the calibrate button when the panel has no touch", () => {
    report({
      display: { type: "spi-lcd", hasTouch: false },
    });
    show(<LocalDisplayCard nodeDeviceId="gs-1" />);
    expect(screen.queryByText("Calibrate touch")).toBeNull();
  });
});
