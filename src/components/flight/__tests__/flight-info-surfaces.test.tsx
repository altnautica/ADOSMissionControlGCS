/**
 * @license GPL-3.0-only
 *
 * Flight surfaces never print a default as a reading: the profile
 * cards ("ArduCopter", a heartbeat as the last flight) and the mission overlay (distance and cross-track error
 * frozen after link loss).
 */

import { useDroneManager } from "@/stores/drone-manager";
import { useMissionStateStore } from "@/lib/mission/mission-state";
import { describe, it, expect, beforeEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { StatisticsCard, VehicleCard } from "@/components/flight/VehicleProfileCards";
import { MissionExecutionOverlay } from "@/components/flight/MissionExecutionOverlay";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useMissionStore } from "@/stores/mission-store";
import { useDroneStore } from "@/stores/drone-store";
import { useHistoryStore } from "@/stores/history-store";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import { TELEMETRY_STALE_MS } from "@/lib/telemetry/freshness";
import type { FleetDrone } from "@/lib/types";

function drone(over: Partial<FleetDrone> = {}): FleetDrone {
  return {
    id: "drone-info",
    name: "Alpha",
    status: "online",
    connectionState: "connected",
    flightMode: "STABILIZE",
    armState: "disarmed",
    lastHeartbeat: Date.now(),
    fcAttached: true,
    ...over,
  };
}

beforeEach(() => {
  cleanup();
  useTelemetryStore.getState().clear();
  useHistoryStore.setState({ records: [] });
  useDroneMetadataStore.setState({ profiles: {} });
});

describe("vehicle profile cards", () => {
  it("claims no frame or firmware the vehicle did not report", () => {
    const { container } = renderWithIntl(<VehicleCard drone={drone()} />);
    expect(container.textContent).not.toContain("ArduCopter");
    expect(container.textContent).toContain("—");
  });

  it("takes the last flight from flight history, not the heartbeat", () => {
    renderWithIntl(<StatisticsCard drone={drone()} />);
    const lastFlight = screen.getByText("Last flight").parentElement?.parentElement?.textContent ?? "";
    expect(lastFlight).toContain("—");
  });
});

describe("MissionExecutionOverlay", () => {
  function seedNav(ageMs: number): void {
    useTelemetryStore.getState().navController.push({
      timestamp: Date.now() - ageMs,
      navBearing: 0,
      targetBearing: 0,
      wpDist: 240,
      altError: 0,
      xtrackError: 3.2,
    });
  }

  beforeEach(() => {
    useDroneStore.setState({ flightMode: "AUTO", lastHeartbeat: Date.now() });
    useMissionStore.setState({ currentWaypoint: null });
    useDroneManager.setState({ selectedDroneId: "drone-overlay" });
    useMissionStateStore.setState({
      inputs: {},
      status: {
        "drone-overlay": {
          state: "active",
          seq: 1,
          total: 3,
          itemReached: null,
          id: null,
          source: "mission_state",
          ageMs: 0,
          landingSeq: false,
        },
      },
    });
  });

  it("shows live distance and cross-track error", () => {
    seedNav(0);
    const { container } = renderWithIntl(<MissionExecutionOverlay />);
    expect(container.textContent).toContain("240 m");
    expect(container.textContent).toContain("3.2 m");
  });

  it("blanks distance and cross-track error once the controller output is stale", () => {
    seedNav(TELEMETRY_STALE_MS + 1_000);
    const { container } = renderWithIntl(<MissionExecutionOverlay />);
    expect(container.textContent).not.toContain("240 m");
    expect(container.textContent).not.toContain("3.2 m");
  });

  it("hides when no live heartbeat backs the mission state", () => {
    seedNav(0);
    useDroneStore.setState({ flightMode: "AUTO", lastHeartbeat: 0 });
    const { container } = renderWithIntl(<MissionExecutionOverlay />);
    expect(container.textContent).toBe("");
  });
});
