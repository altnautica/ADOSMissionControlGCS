/**
 * Render smoke test for SystemTab. Stubs the sub-panels and the disconnected
 * fallback.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi } from "vitest";
import { renderWithIntl as render } from "../../helpers/intl-wrapper";

vi.mock("@/stores/agent-connection", () => ({
  useAgentConnectionStore: (sel: (s: unknown) => unknown) =>
    sel({ connected: true, nodeDeviceId: "node-1" }),
}));

vi.mock("@/components/command/AgentDisconnectedPage", () => ({
  AgentDisconnectedPage: () => <div data-testid="disconnected" />,
}));

vi.mock("@/components/command/system/HardwareStatusPanel", () => ({
  HardwareStatusPanel: () => <div data-testid="hardware-status-panel" />,
}));

vi.mock("@/components/command/overview/node-agent-cards", () => ({
  NodeAgentStatus: () => <div data-testid="agent-status" />,
  NodeServices: () => <div data-testid="services-panel" />,
}));

vi.mock("@/components/command/system/FleetNetworkPanel", () => ({
  FleetNetworkPanel: () => <div data-testid="fleet-network-panel" />,
}));

vi.mock("@/components/command/system/RadioNetworkHealthPanel", () => ({
  RadioNetworkHealthPanel: () => <div data-testid="radio-network-health-panel" />,
  useHasRadioSurface: () => false,
}));

vi.mock("@/components/command/system/RegulatoryRegionPanel", () => ({
  RegulatoryRegionPanel: () => <div data-testid="regulatory-region-panel" />,
  useMayHaveRadio: () => false,
}));

vi.mock("@/components/command/system/PluginHardwarePanels", () => ({
  PluginHardwarePanels: () => <div data-testid="plugin-hardware-panels" />,
}));

import { SystemTab } from "@/components/command/SystemTab";

describe("SystemTab", () => {
  it("renders the three sub-panels when connected", () => {
    const { getByTestId } = render(<SystemTab nodeDeviceId="node-1" />);
    expect(getByTestId("hardware-status-panel")).toBeTruthy();
    expect(getByTestId("services-panel")).toBeTruthy();
    expect(getByTestId("fleet-network-panel")).toBeTruthy();
  });

  it("offers a host-only node its agent instead of the radio cards", () => {
    const { getByTestId, queryByTestId } = render(<SystemTab profile="workstation" nodeDeviceId="node-1" />);
    expect(getByTestId("agent-status")).toBeTruthy();
    expect(getByTestId("services-panel")).toBeTruthy();
    expect(queryByTestId("hardware-status-panel")).toBeNull();
    expect(queryByTestId("fleet-network-panel")).toBeNull();
  });
});
