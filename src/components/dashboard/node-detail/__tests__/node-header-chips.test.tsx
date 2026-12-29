/**
 * The header's state chips: the arm state only while the flight controller is
 * heard, a battery only while it is reported, and the setup chip only on the
 * ground for a controller whose ground setup is not done.
 * @license GPL-3.0-only
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";
import type { SetupStatus, WizardState } from "@/lib/fc-setup/types";
import type { NodeEntry } from "@/stores/node-registry/types";

const engine: { status: SetupStatus | null } = { status: null };
vi.mock("@/lib/fc-setup/use-fc-setup", () => ({
  useAgentFcSetup: () => (engine.status ? { status: engine.status } : null),
}));

import { AircraftSetupChip, NodeBatteryChip, NodeFcChip } from "../NodeHeaderChips";
import { useClockStore } from "@/stores/clock-store";
import { useFlightScreenStore } from "@/stores/flight-screen-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useSettingsStore } from "@/stores/settings-store";

const ID = "node:a";
const NOW = 1_700_000_000_000;

function seed(fc: Partial<NodeEntry["fc"]>, profile = "drone") {
  useNodeRegistryStore.setState({
    nodes: { [ID]: { nodeId: ID, presence: { profile }, fc: { managedId: ID, ...fc } } as unknown as NodeEntry },
  });
}

function setup(ground: WizardState, blockers: string[] = []): SetupStatus {
  return {
    uid: "fc-1",
    firmware: "ArduCopter",
    firmware_version: "4.5.7",
    vehicle_class: "multirotor",
    running: null,
    wizards: [{ id: "ground", state: ground, available: blockers.length === 0, blockers, completed_at: null, steps: [] }],
    report: null,
    revert: null,
  };
}

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  useClockStore.setState({ now: NOW });
  useSettingsStore.setState({ batteryWarningPct: 25, batteryCriticalPct: 15 });
  engine.status = null;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useNodeRegistryStore.setState({ nodes: {} });
  useFlightScreenStore.setState({ mounted: 0 });
});

describe("NodeFcChip", () => {
  it("shows ARMED only while the controller is heard", () => {
    seed({ armState: "armed", flightMode: "LOITER", lastHeartbeat: NOW });
    renderWithIntl(<NodeFcChip droneId={ID} isConnected />);
    expect(screen.getByTestId("node-fc-chip").textContent).toBe("ArmedLOITER");
    act(() => useClockStore.setState({ now: NOW + 60_000 }));
    expect(screen.getByTestId("node-fc-chip").textContent).toBe("Flight controller silent");
  });
});

describe("NodeBatteryChip", () => {
  it("hides a battery nobody reports any more", () => {
    seed({ battery: { timestamp: NOW, voltage: 15, current: 1, remaining: 12, consumed: 0 } });
    renderWithIntl(<NodeBatteryChip droneId={ID} />);
    expect(screen.getByTestId("node-battery-chip").className).toContain("status-error");
    act(() => useClockStore.setState({ now: NOW + 60_000 }));
    expect(screen.queryByTestId("node-battery-chip")).toBeNull();
  });
});

describe("AircraftSetupChip", () => {
  const chip = () => screen.queryByTestId("aircraft-setup-chip");

  it("shows until the ground setup is done", () => {
    seed({ armState: "disarmed" });
    engine.status = setup("not_started");
    const view = renderWithIntl(<AircraftSetupChip droneId={ID} />);
    expect(chip()?.getAttribute("href")).toBe("/config/aircraft-setup?drone=node%3Aa");
    engine.status = setup("done");
    view.rerender(<AircraftSetupChip droneId={ID} />);
    expect(chip()).toBeNull();
  });

  it("stays away without a setup engine, in flight, and on a node with no controller", () => {
    seed({ armState: "disarmed" });
    const view = renderWithIntl(<AircraftSetupChip droneId={ID} />);
    expect(chip()).toBeNull();
    engine.status = setup("not_started");
    seed({ armState: "armed" });
    view.rerender(<AircraftSetupChip droneId={ID} />);
    expect(chip()).toBeNull();
    seed({ armState: "disarmed" }, "workstation");
    view.rerender(<AircraftSetupChip droneId={ID} />);
    expect(chip()).toBeNull();
  });

  it("stays away from a vehicle the setup engine never supports, but not from one it only waits on", () => {
    seed({ armState: "disarmed" });
    engine.status = setup("not_started", ["setup.blocker.unsupported_firmware"]);
    const view = renderWithIntl(<AircraftSetupChip droneId={ID} />);
    expect(chip()).toBeNull();
    engine.status = setup("not_started", ["setup.blocker.detecting"]);
    view.rerender(<AircraftSetupChip droneId={ID} />);
    expect(chip()).not.toBeNull();
  });
});
