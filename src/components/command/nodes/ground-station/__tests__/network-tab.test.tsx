/**
 * @license GPL-3.0-only
 *
 * The ground station's Network tab against the bodies a real node serves, and
 * against a node that refuses a write because its drone is armed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithIntl } from "../../../../../../tests/helpers/intl-wrapper";
import { ToastProvider } from "@/components/ui/toast";
import { useDirtyPanelsStore } from "@/stores/dirty-panels-store";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useUiStore } from "@/stores/ui-store";
import { NetworkTab } from "../NetworkTab";

vi.mock("@/components/command/settings/use-node-direct-agent", () => {
  const agent = { agentUrl: "http://gs.example:8080", apiKey: "key", client: null };
  return { useNodeDirectAgent: () => agent };
});
vi.mock("@/components/hardware/network/AdapterStabilityCard", () => ({ AdapterStabilityCard: () => null }));
vi.mock("@/components/hardware/network/WifiPowersaveCard", () => ({ WifiPowersaveCard: () => null }));

const MODEM = {
  enabled: false, apn: null, cap_mb: null, connected: null, iface: null, ip: null, signal_quality: null,
  technology: null, operator: null, state: null, data_used_mb: null, percent: null,
};
const NETWORK = {
  ap: {
    enabled: true, running: true, ssid: "ADOS-GS-1a2b", channel: 6, interface: "wlan0",
    gateway: "192.168.4.1", connected_clients: [],
  },
  wifi_client: { available: true, connected: false },
  ethernet: null,
  modem_4g: MODEM,
  active_uplink: null,
  priority: ["ethernet"],
  share_uplink: false,
};

const writes: string[] = [];

beforeEach(() => {
  writes.length = 0;
  useGroundStationStore.getState().reset();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(String(url));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (init?.method === "PUT") {
      writes.push(`${pathname}${search}`);
      return search
        ? json(NETWORK.ap)
        : json({ error: "E_ARMED", message: "Vehicle is armed", override: "force" }, 409);
    }
    if (pathname.endsWith("/network")) return json(NETWORK);
    if (pathname.endsWith("/modem")) return json(MODEM);
    if (pathname.endsWith("/priority")) return json({ priority: ["ethernet"] });
    return json({ mode: null });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = () => renderWithIntl(<ToastProvider><NetworkTab nodeDeviceId="gs-1" /></ToastProvider>);

describe("NetworkTab", () => {
  it("renders a real answer and asks before overriding an armed vehicle", async () => {
    show();
    const name = await screen.findByLabelText<HTMLInputElement>("SSID");
    expect(name.value).toBe("ADOS-GS-1a2b");
    fireEvent.change(name, { target: { value: "ADOS-GS-field" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const confirm = within(await screen.findByRole("alertdialog")).getAllByRole("button");
    fireEvent.click(confirm[confirm.length - 1]);
    await waitFor(() => expect(writes).toEqual(["/api/v1/ground-station/network/ap"]));

    const armed = await screen.findByRole("alertdialog");
    const buttons = within(armed).getAllByRole("button");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(writes[1]).toBe("/api/v1/ground-station/network/ap?force=1"));
    await screen.findByText("Access point settings saved.");
  });

  it("opens the Cellular page, after asking about unsaved edits", async () => {
    show();
    const open = await screen.findByRole("button", { name: "Open Cellular" });
    useDirtyPanelsStore.getState().register("page", 1, { save: async () => ({ ok: true }), discard: () => {} });
    fireEvent.click(open);
    expect(useUiStore.getState().pendingAgentPanel).toBeNull();
    useDirtyPanelsStore.getState().discardAndLeave();
    expect(useUiStore.getState().pendingAgentPanel).toBe("cellular");
    useUiStore.setState({ pendingAgentPanel: null, pendingDetailTab: null });
  });
});
