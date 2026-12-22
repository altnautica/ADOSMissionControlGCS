/**
 * @module home/node-home.test
 * @description The node home shows a node only what that node has: its own
 * agent's readings and never the attached one's, instruments for a node that
 * flies, and a working page for a profile nobody arranged.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

// Several stores under the overview are persisted; bind a deterministic
// in-memory localStorage before the store modules resolve the global.
vi.hoisted(() => {
  const mem = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size;
      },
    },
  });
});

// Canvas, map and video each need a browser; their own tests cover them.
vi.mock("../flight/FlightDisplay", () => ({
  FlightDisplay: ({ hasVideo }: { hasVideo: boolean }) => <div data-testid="pfd" data-video={hasVideo} />,
  HorizonToggle: () => null,
}));
vi.mock("../HomeMap", () => ({ HomeMap: () => <div data-testid="map" /> }));
vi.mock("@/components/dashboard/DashboardMap", () => ({ DashboardMap: () => <div data-testid="fleet-map" /> }));
vi.mock("@/components/command/shared/VideoFeedCard", () => ({ VideoFeedCard: () => <div data-testid="feed" /> }));
vi.mock("@/components/command/nodes/ground-station/use-gs-poll", () => ({
  useGroundStationPoll: () => {},
  useAgentPoll: () => {},
}));

import messages from "../../../../../locales/en.json";
import { NodeHome } from "../NodeHome";
import type { SurfaceContext } from "@/components/dashboard/node-detail/surface-types";
import type { AgentStatus } from "@/lib/agent/types";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useNodeHomeStore } from "@/stores/node-home-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useTelemetryStore } from "@/stores/telemetry-store";

const m = messages.nodeHome;
const NODE_ID = "node:n-1";
const fetchServices = vi.fn(async () => true);
const fetchLogs = vi.fn(async () => {});

function ctx(over: Partial<SurfaceContext> = {}, profile = "drone"): SurfaceContext {
  return {
    droneId: NODE_ID,
    drone: { id: NODE_ID, name: "Node", profile, agentIdentityKnown: true },
    displayName: "Node",
    isConnected: false,
    firmwareType: null,
    agentDeviceId: "n-1",
    agentIdentityKnown: true,
    relayReach: null,
    fcLinking: false,
    radioPresent: "absent",
    visionPresent: "absent",
    crsfPresent: "absent",
    gnssPresent: "absent",
    loraPresent: "absent",
    role: "drone",
    capabilitiesKnown: true,
    showLockedTabs: false,
    pluginHomeTabs: [],
    ...over,
  } as unknown as SurfaceContext;
}

function attach(nodeDeviceId: string) {
  useAgentConnectionStore.setState({
    nodeDeviceId,
    agentUrl: "http://192.0.2.10:8080",
    apiKey: null,
    client: null,
    connected: true,
  } as never);
  useAgentSystemStore.setState({
    status: { version: "1.0.0", board: { name: "Attached board" } } as unknown as AgentStatus,
    services: [],
    fetchServices,
    fetchResources: vi.fn(async () => true),
    fetchLogs,
  });
}

function show(c: SurfaceContext) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <NodeHome ctx={c} />
    </NextIntlClientProvider>,
  );
}

const tabs = () => within(screen.getByRole("tablist", { name: m.panels })).getAllByRole("tab").map((t) => t.textContent);
const panes = () => screen.getAllByRole("region").map((r) => r.getAttribute("data-view")).filter(Boolean);

beforeEach(() => {
  fetchServices.mockClear();
  fetchLogs.mockClear();
});
afterEach(() => {
  cleanup();
  useNodeHomeStore.setState({ byProfile: {} });
  useAgentConnectionStore.setState({ nodeDeviceId: null, agentUrl: null, connected: false } as never);
  useAgentSystemStore.setState({ status: null, resources: null } as never);
  useNodeRegistryStore.setState({ nodes: {} } as never);
  useTelemetryStore.getState().clear();
});

describe("node home", () => {
  it("opens a drone on its instruments and the map", () => {
    attach("n-1");
    show(ctx());
    expect(panes()).toEqual(["flight", "map"]);
    expect(tabs()).toContain(m.modules.actions);
    expect(tabs()).toContain(m.modules.logs);
    expect(screen.getByTestId("pfd").dataset.video).toBe("true");
  });

  it("gives a bare flight controller the same page and offers it a computer", () => {
    attach("other");
    show(
      ctx({
        agentDeviceId: null,
        agentIdentityKnown: false,
        drone: { id: NODE_ID, name: "FC" } as never,
      }),
    );
    expect(panes()).toEqual(["flight", "map"]);
    expect(screen.getByTestId("pfd").dataset.video).toBe("false");
    expect(tabs()).not.toContain(m.modules.logs);
    fireEvent.click(screen.getByRole("tab", { name: m.modules.companion }));
    expect(screen.getByText(messages.nodeConsole.companionCta.title)).toBeTruthy();
  });

  it("keeps another node's agent readings off a drone's page", () => {
    attach("other");
    show(ctx());
    expect(screen.getByText(messages.dronePanel.companionOffline.title)).toBeTruthy();
    expect(tabs()).not.toContain(m.modules.agent);
    expect(tabs()).not.toContain(m.modules.logs);
    expect(fetchServices).not.toHaveBeenCalled();
  });

  it("says this browser is not connected, not unreachable, for a node that is heard", () => {
    useNodeRegistryStore.setState({
      nodes: { [NODE_ID]: { presence: { lastHeartbeat: Date.now() }, fc: { lastHeartbeat: 0 } } },
    } as never);
    attach("other");
    show(ctx());
    expect(screen.getByText(messages.agent.notAttached.title)).toBeTruthy();
    expect(screen.queryByText(messages.dronePanel.companionOffline.title)).toBeNull();
  });

  it("does not take a flight-controller heartbeat for the companion being live", () => {
    useNodeRegistryStore.setState({
      nodes: { [NODE_ID]: { presence: { lastHeartbeat: 0 }, fc: { lastHeartbeat: Date.now() } } },
    } as never);
    attach("other");
    show(ctx());
    expect(screen.getByText(messages.dronePanel.companionOffline.title)).toBeTruthy();
  });

  it.each(["ground-station", "visor", "workstation"])(
    "withholds the attached node's readings on another %s's page",
    (profile) => {
      attach("other");
      show(ctx({}, profile));
      expect(screen.getByText(messages.agent.notAttached.title)).toBeTruthy();
      expect(screen.queryByText("Attached board")).toBeNull();
      expect(fetchServices).not.toHaveBeenCalled();
      expect(fetchLogs).not.toHaveBeenCalled();
    },
  );

  it("opens a ground station on its received picture and the fleet, with its radio values", () => {
    attach("n-1");
    show(ctx({}, "ground-station"));
    expect(panes()).toEqual(["downlink", "fleetMap"]);
    expect(tabs()).toContain(m.modules.mesh);
    expect(tabs()).not.toContain(m.modules.actions);
    expect(screen.getByText(m.metrics.linkRssi)).toBeTruthy();
  });

  it("gives a profile it does not know a page from what the node has", () => {
    attach("n-1");
    show(ctx({}, "unknown"));
    expect(panes()).toEqual(["load", "host"]);
    expect(tabs()).toEqual([m.modules.logs, m.modules.agent, m.modules.quick]);
    cleanup();
    show(ctx({ isConnected: true }, "unknown"));
    expect(tabs()).toContain(m.modules.actions);
  });

  it("shows an extension's tab under its own title, after the built-in ones", () => {
    attach("n-1");
    show(ctx({ pluginHomeTabs: [{ id: "x:com.example.spray/tank", label: "Spray tank", icon: () => null, order: 10, render: () => <p>12 L left</p> }] as never }));
    expect(tabs().at(-1)).toBe("Spray tank");
    fireEvent.click(screen.getByRole("tab", { name: "Spray tank" }));
    expect(screen.getByText("12 L left")).toBeTruthy();
  });

  it("swaps the panes and keeps them swapped for the next node of the profile", () => {
    attach("n-1");
    const page = show(ctx());
    fireEvent.click(screen.getAllByRole("button", { name: m.swap })[0]);
    expect(panes()).toEqual(["map", "flight"]);
    page.unmount();
    show(ctx());
    expect(panes()).toEqual(["map", "flight"]);
  });

  it("expands one view over the page and restores with Escape", () => {
    attach("n-1");
    show(ctx());
    fireEvent.click(screen.getAllByRole("button", { name: m.expand })[1]);
    expect(panes()).toEqual(["map"]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(panes()).toEqual(["flight", "map"]);
  });

  it("shows a value only while it is current, and lets the operator change the set", () => {
    attach("n-1");
    const at = Date.now();
    useTelemetryStore.getState().pushBattery({ timestamp: at - 60_000, voltage: 22.2, remaining: 71 });
    show(ctx());
    const battery = () => document.querySelector('[data-metric="battery"]');
    expect(battery()?.textContent).toContain("—");
    expect(battery()?.textContent).not.toContain("71");
    fireEvent.click(screen.getByRole("button", { name: m.quickEdit }));
    fireEvent.click(screen.getByRole("button", { name: `Remove ${m.metrics.battery}` }));
    fireEvent.click(screen.getByRole("button", { name: m.quickDone }));
    expect(battery()).toBeNull();
    expect(useNodeHomeStore.getState().byProfile.drone?.quick).not.toContain("battery");
  });
});
