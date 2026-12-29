/**
 * @description The log page offers what reads the connected firmware's own
 * logs, and names the sticks in the order that firmware sends them.
 * @license GPL-3.0-only
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import { useDroneManager } from "@/stores/drone-manager";
import { useTelemetryStore } from "@/stores/telemetry-store";
import type { FirmwareType } from "@/lib/protocol/types";
import { LogsPage } from "../LogsPage";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

const connect = (firmwareType: FirmwareType) => {
  const vehicleInfo = { firmwareType, vehicleClass: "copter", vehicleType: 2 };
  const facets = firmwareType === "betaflight" || firmwareType === "inav" ? { msp: {} } : {};
  const protocol = { isConnected: false, facets, getVehicleInfo: () => vehicleInfo };
  useDroneManager.setState({ selectedDroneId: "d1", drones: new Map([["d1", { id: "d1", name: "D1", protocol, vehicleInfo }]]) } as never);
};

beforeEach(() => {
  const { rc, position, vfr } = useTelemetryStore.getState();
  for (const ring of [rc, position, vfr]) ring.clear();
});
afterEach(() => {
  cleanup();
  useDroneManager.setState({ selectedDroneId: null, drones: new Map() });
});

describe("LogsPage", () => {
  it.each([
    ["px4", "PX4 Flight Review"], ["betaflight", "Betaflight Blackbox Explorer"], ["inav", "INAV Blackbox Explorer"],
  ] as const)("offers %s its own tool and no DataFlash file", (firmware, tool) => {
    connect(firmware);
    renderWithIntl(<LogsPage />);
    expect(screen.getByText(tool)).toBeInTheDocument();
    expect(screen.queryByText("ArduPilot Log Plotter")).toBeNull();
    expect(screen.queryByRole("button", { name: "Open log" })).toBeNull();
  });

  it.each([["betaflight", 1700, 1200], ["ardupilot-copter", 1200, 1700]] as const)("names the sticks of %s in its own order", (firmware, yaw, throttle) => {
    connect(firmware);
    useTelemetryStore.getState().rc.push({ timestamp: Date.now(), channels: [1500, 1510, firmware === "betaflight" ? yaw : throttle, firmware === "betaflight" ? throttle : yaw], rssi: 200 });
    renderWithIntl(<LogsPage />);
    const said = (label: string) => screen.getByText(label, { selector: "span" }).parentElement?.textContent;
    expect(said("Throttle")).toContain(String(throttle));
    expect(said("Yaw")).toContain(String(yaw));
  });

  it("takes iNav's climb rate from the height message and asks for no vibration", () => {
    connect("inav");
    const { position, vfr } = useTelemetryStore.getState();
    position.push({ timestamp: Date.now(), lat: 1, lon: 2, alt: 60, relativeAlt: 40, heading: 0, groundSpeed: 5 });
    vfr.push({ timestamp: Date.now(), alt: 40, climb: 1.5 });
    renderWithIntl(<LogsPage />);
    expect(screen.getByRole("group", { name: "Climb rate" })).toHaveTextContent("1.5");
    expect(screen.queryByRole("group", { name: "Vibration" })).toBeNull();
  });
});
