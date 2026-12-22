/**
 * @license GPL-3.0-only
 *
 * DroneCAN on PX4: the ArduPilot Bus setup (CAN_P and CAN_D families) is not offered;
 * the page opens on the node browser and says where PX4 configures CAN.
 */

import { describe, it, expect, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen } from "@testing-library/react";

import messages from "../../../../../locales/en.json";

const state = { firmwareType: "px4" };
const busSetup = vi.hoisted(() => vi.fn((_enabled: boolean) => ({ model: { values: new Map(), dirty: new Set() }, fields: { can1: [], can2: [], bridge: [] } })));

vi.mock("@/hooks/use-firmware-capabilities", () => ({
  useFirmwareCapabilities: () => ({ firmwareType: state.firmwareType }),
}));
vi.mock("../use-bus-setup", () => ({ useBusSetup: busSetup }));
vi.mock("@/stores/drone-manager", () => {
  const drone = { name: "Charlie-03", protocol: {} };
  return { useDroneManager: (sel: (x: unknown) => unknown) => sel({ getSelectedDrone: () => drone }) };
});
vi.mock("../use-dronecan-session", () => ({
  useDroneCanSession: () => ({ state: { status: "closed" }, open: vi.fn(), close: vi.fn() }),
}));
vi.mock("../CanStatusBanner", () => ({ CanStatusBanner: () => null }));
vi.mock("../CanSessionCard", () => ({ CanSessionCard: () => null }));
vi.mock("../BusSetupSection", () => ({ BusSetupSection: () => <div>bus-setup-body</div> }));
vi.mock("../NodeBrowserSection", () => ({ NodeBrowserSection: () => <div>node-browser-body</div> }));
vi.mock("../BusMonitorSection", () => ({ BusMonitorSection: () => null }));
vi.mock("../DiagnosticsSection", () => ({ DiagnosticsSection: () => null }));
vi.mock("../NodeParamEditor", () => ({ NodeParamEditor: () => null }));
vi.mock("../TestUtilitiesSection", () => ({ TestUtilitiesSection: () => null }));
vi.mock("../debug/DebugDrawer", () => ({ DebugDrawer: () => null }));

import { CanConfigPage } from "../CanConfigPage";

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CanConfigPage />
    </NextIntlClientProvider>,
  );
}

describe("CanConfigPage · firmware routing", () => {
  it("PX4 hides Bus setup, opens the node browser and reads no CAN_P* params", () => {
    state.firmwareType = "px4";
    busSetup.mockClear();
    renderPage();
    expect(screen.queryByRole("tab", { name: messages.canConfig.sections.busSetup })).toBeNull();
    expect(screen.queryByText("bus-setup-body")).toBeNull();
    expect(screen.getByText("node-browser-body")).toBeInTheDocument();
    expect(screen.getByText(messages.canConfig.px4BusSetup)).toBeInTheDocument();
    expect(busSetup.mock.calls.every(([enabled]) => enabled === false)).toBe(true);
  });

  it("ArduPilot keeps Bus setup as the first section", () => {
    state.firmwareType = "ardupilot-copter";
    renderPage();
    expect(screen.getByText("bus-setup-body")).toBeInTheDocument();
  });
});
