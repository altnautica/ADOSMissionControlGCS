/**
 * @license GPL-3.0-only
 *
 * Dismissing the failsafe banner acknowledges the conditions on screen for one
 * drone. It must never hide a new condition, an escalation, another drone's
 * alerts, or an emergency for longer than a short snooze.
 */

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl as render } from "../../../../tests/helpers/intl-wrapper";
import { FailsafeAlertBanner } from "@/components/flight/FailsafeAlertBanner";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useClockStore } from "@/stores/clock-store";
import { useFlightScreenStore } from "@/stores/flight-screen-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useTelemetryStore } from "@/stores/telemetry-store";

const T0 = 1_700_000_000_000;
let now = T0;

function seedBattery(remaining: number) {
  useClockStore.setState({ now });
  useTelemetryStore.getState().clear();
  useTelemetryStore.getState().pushBattery({
    timestamp: now,
    voltage: 15.2,
    current: 10,
    remaining,
    consumed: 100,
  });
}

function dismiss() {
  fireEvent.click(screen.getByRole("button", { name: "Dismiss failsafe alerts" }));
}

describe("FailsafeAlertBanner dismissal", () => {
  beforeEach(() => {
    now = T0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    useDroneStore.setState({ connectionState: "connected", systemStatus: 3 });
    useDroneManager.setState({ selectedDroneId: "drone-a" });
    useSettingsStore.setState({ batteryWarningPct: 25, batteryCriticalPct: 15 });
    seedBattery(20);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useTelemetryStore.getState().clear();
    useDroneStore.setState({ connectionState: "disconnected", systemStatus: 0 });
    useDroneManager.setState({ selectedDroneId: null });
  });

  it("keeps a dismissed warning hidden while nothing changes", () => {
    render(<FailsafeAlertBanner />);
    expect(screen.getByText("Battery low: 20%")).toBeTruthy();
    dismiss();
    now = T0 + 20_000;
    act(() => seedBattery(20));
    expect(screen.queryByText("Battery low: 20%")).toBeNull();
  });

  it("re-shows at once when the FC declares an emergency after a dismissal", () => {
    render(<FailsafeAlertBanner />);
    dismiss();
    act(() => useDroneStore.setState({ systemStatus: 6 }));
    expect(screen.getByText("Emergency")).toBeTruthy();
  });

  it("re-shows within one throttle window when a dismissed condition escalates", async () => {
    render(<FailsafeAlertBanner />);
    dismiss();
    act(() => seedBattery(12));
    // Telemetry reaches the banner through the 250 ms throttled version.
    await waitFor(() => expect(screen.getByText("Battery critical: 12%")).toBeTruthy());
  });

  it("shows another drone's alerts after a dismissal on the first drone", () => {
    render(<FailsafeAlertBanner />);
    dismiss();
    act(() => useDroneManager.setState({ selectedDroneId: "drone-b" }));
    expect(screen.getByText("Battery low: 20%")).toBeTruthy();
  });

  it("snoozes an emergency for at most ten seconds", () => {
    useDroneStore.setState({ systemStatus: 6 });
    render(<FailsafeAlertBanner />);
    dismiss();
    expect(screen.queryByText("Emergency")).toBeNull();
    now = T0 + 11_000;
    act(() => seedBattery(20));
    expect(screen.getByText("Emergency")).toBeTruthy();
  });

  it("shows flight termination as an emergency", () => {
    useDroneStore.setState({ systemStatus: 8 });
    render(<FailsafeAlertBanner />);
    expect(screen.getByText("Flight termination")).toBeTruthy();
  });

  it("judges the battery by the operator's own bands", () => {
    useSettingsStore.setState({ batteryWarningPct: 18, batteryCriticalPct: 10 });
    render(<FailsafeAlertBanner />);
    expect(screen.queryByTestId("failsafe-banner")).toBeNull();
  });

  it("drops a reading whose stream has stopped", () => {
    render(<FailsafeAlertBanner />);
    expect(screen.getByText("Battery low: 20%")).toBeTruthy();
    now = T0 + 30_000;
    act(() => useClockStore.setState({ now }));
    expect(screen.queryByTestId("failsafe-banner")).toBeNull();
  });

  it("leaves the flight screen to the cockpit's own alerts", () => {
    useDroneStore.setState({ systemStatus: 6 });
    useFlightScreenStore.setState({ mounted: 1 });
    render(<FailsafeAlertBanner />);
    expect(screen.queryByTestId("failsafe-banner")).toBeNull();
    act(() => useFlightScreenStore.setState({ mounted: 0 }));
    expect(screen.getByText("Emergency")).toBeTruthy();
  });
});
