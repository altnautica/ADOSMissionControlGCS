/**
 * The demo agent answers for the node on screen: its pack, its flight
 * controller's firmware, its cameras and its extension pages, never another
 * vehicle's, and the pilot counts waypoints as the Overview does.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Arming starts the flight log's weather and place lookups; keep them off the network.
vi.mock("@/lib/environment/weather-provider", () => ({ getWeatherSnapshot: async () => undefined }));
vi.mock("@/lib/geocoding/reverse", () => ({ reverseGeocode: async () => undefined }));

import { DEMO_AGENTS, buildDemoStatus } from "@/mock/demo-seed/fleet";
import { seedFocusedAgentSystem } from "@/mock/demo-seed/agent-system";
import { buildMockBatteryHealth } from "@/mock/agent/battery";
import { getMockVisorCapabilities } from "@/mock/agent/capabilities";
import { mockEngine } from "@/mock/engine";
import { demoArFrame } from "@/mock/mock-layers";
import { MockAgentClient } from "@/mock/mock-agent";
import { mockPilot } from "@/mock/mock-pilot";
import { getDemoDronePluginInstalls, getDemoNodePageInstallRows } from "@/mock/mock-plugins";
import { useDroneManager } from "@/stores/drone-manager";
import { useMissionStore } from "@/stores/mission-store";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { resolveNodeId, useNodeRegistryStore } from "@/stores/node-registry";

const NAVIGATION = "com.altnautica.navigation";

function focus(deviceId: string): void {
  useDroneManager.getState().selectDrone(resolveNodeId(deviceId));
  seedFocusedAgentSystem(Date.now());
}

beforeEach(() => {
  vi.useFakeTimers();
  mockEngine.start(200);
});
afterEach(() => {
  mockPilot.stop();
  mockEngine.stop();
  useDroneManager.getState().clear();
  useNodeRegistryStore.getState().clear();
  vi.useRealTimers();
});

describe("the demo agent's answers", () => {
  it("report the drone's own pack, and no countdown on the ground", () => {
    focus("echo-5");
    const [parked] = buildMockBatteryHealth(Date.now()).packs;
    expect(parked).toMatchObject({ remaining_pct: 84, current_a: 0, prediction: { state: "idle", eta_s: null } });
    expect(parked.cell_voltages_v).toHaveLength(6);

    focus("charlie-3");
    vi.advanceTimersByTime(300_000);
    const live = useNodeRegistryStore.getState().getEntry(resolveNodeId("charlie-3"))!.fc.battery!;
    const [flying] = buildMockBatteryHealth(Date.now()).packs;
    expect(live.remaining).toBeLessThan(65);
    expect(flying.remaining_pct).toBe(Math.round(live.remaining));
    expect(flying.current_a).toBeGreaterThan(5);
    expect(flying.prediction.eta_s).toBeGreaterThan(0);

    // The fleet list reads the same charge.
    const agent = DEMO_AGENTS.find((a) => a.deviceId === "charlie-3")!;
    expect(buildDemoStatus(agent, 0, Date.now()).telemetry?.battery?.remaining).toBe(Math.round(live.remaining));
  });

  it("name the vehicle's firmware and sign nothing where it cannot sign", async () => {
    vi.useRealTimers();
    const client = new MockAgentClient();
    focus("kilo-11");
    expect(await client.getSigningCapability()).toMatchObject({ supported: false, reason: "msp_protocol", firmware_name: "Betaflight" });
    expect(await client.getSigningCounters()).toMatchObject({ tx_signed_count: 0, rx_signed_count: 0 });
    focus("echo-5");
    expect(await client.getSigningCapability()).toMatchObject({ supported: true, firmware_name: "ArduPilot", firmware_version: "4.5.7" });
  });

  it("offer Navigation where the flight controller takes a position", () => {
    for (const [id, offered] of [["kilo-11", false], ["november-14", true], ["echo-5", true]] as const) {
      focus(id);
      expect(getDemoNodePageInstallRows().some((r) => r.pluginId === NAVIGATION)).toBe(offered);
      expect(getDemoDronePluginInstalls(id).some((p) => p.pluginId === NAVIGATION)).toBe(offered);
    }
  });

  it("list a node's own cameras, and none where there are none", async () => {
    vi.useRealTimers();
    const client = new MockAgentClient();
    focus("visor-1");
    const names = getMockVisorCapabilities().cameras.map((c) => c.name);
    expect((await client.listCameras()).cameras.map((c) => c.name)).toEqual(names);
    expect((await client.getCameraRoster()).map((c) => c.name)).toEqual(names);
    focus("groundstation-1");
    expect((await client.listCameras()).cameras).toEqual([]);
    expect(await client.getCameraRoster()).toEqual([]);
    expect((await client.getPeripherals()).some((p) => p.type === "gimbal_controller")).toBe(false);
  });
});

describe("the demo's waypoint numbers", () => {
  it("are the Overview's in the pilot state and in the picture", async () => {
    const id = resolveNodeId("alpha-1");
    focus("alpha-1");
    await vi.advanceTimersByTimeAsync(3000);
    mockPilot.start(id);
    await vi.advanceTimersByTimeAsync(300);
    const { currentWaypoint, waypoints } = useMissionStore.getState();
    expect(currentWaypoint).not.toBeNull();
    const mission = useNavStreamStore.getState().byDrone[id]!.pilot!.data.mission!;
    expect(mission).toMatchObject({ seq: currentWaypoint! + 1, total: waypoints.length });
  });

  it("are absent from the picture without a mission", () => {
    const items = (route: Parameters<typeof demoArFrame>[3]) =>
      (demoArFrame(0, "main", 0, route).cameras as Record<string, { items: { t: string; seq?: number }[] }>).main.items;
    expect(items(null).some((i) => i.t === "wp" || i.t === "leg")).toBe(false);
    const last = items({ seq: 9, total: 9, distM: 50, etaS: 10 });
    expect(last.filter((i) => i.t === "wp").map((i) => i.seq)).toEqual([9]);
  });
});
