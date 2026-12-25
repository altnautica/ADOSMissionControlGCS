/**
 * @license GPL-3.0-only
 *
 * A session that closes by itself leaves what was known of the aircraft on its
 * node row: that it was armed, where it was and when it was last heard. The
 * row lets go of it when a session attaches again or the operator disconnects.
 * Arm time and heartbeat are kept per drone, so looking at another drone and
 * back loses neither.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDroneManager } from "../drone-manager";
import { useDroneStore } from "../drone-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { selectFleetDrones } from "@/stores/node-registry/select-fleet-drones";
import { mergeLostDirectFcs } from "@/hooks/use-fleet-nodes";
import { MockProtocol } from "@/mock/mock-protocol";
import type { ConnectionMeta } from "@/lib/connection-meta";
import type { Transport } from "@/lib/protocol/types";
import type { PositionData } from "@/lib/types";

const NODE = "node:lost-1";
const T0 = 1_000_000;
const AGENT_LINK: ConnectionMeta = { type: "websocket", url: "ws://192.168.1.50:8765/" };
const SERIAL_LINK: ConnectionMeta = { type: "serial", portVendorId: 0x1209, portProductId: 0x5740 };

const POSITION: PositionData = {
  timestamp: T0,
  lat: 12.9,
  lon: 77.6,
  alt: 930,
  relativeAlt: 30,
  heading: 90,
  groundSpeed: 5,
  airSpeed: 5,
  climbRate: 0,
};

function transport(): Transport {
  return {
    type: "websocket",
    connect: async () => {},
    disconnect: async () => {},
    send: () => {},
    on: () => {},
    off: () => {},
    isConnected: true,
    canCommand: true,
  };
}

/** Connect `id` and return a way to close its last link from outside. */
async function connect(id: string, meta: ConnectionMeta) {
  const protocol = new MockProtocol();
  const closed = new Set<() => void>();
  const position = new Set<(d: PositionData) => void>();
  protocol.onDisconnect = (cb) => {
    closed.add(cb);
    return () => void closed.delete(cb);
  };
  protocol.onPosition = (cb) => {
    position.add(cb);
    return () => void position.delete(cb);
  };
  const link = transport();
  const vehicleInfo = await protocol.connect(link);
  useDroneManager.getState().addDrone(id, "Alpha", protocol, link, vehicleInfo, meta, {
    ownsFleetRow: !id.startsWith("node:"),
  });
  return {
    heartbeat: (armed: boolean) => protocol.emitHeartbeat(armed, "AUTO"),
    report: (p: PositionData) => position.forEach((cb) => cb(p)),
    close: () => [...closed].forEach((cb) => cb()),
  };
}

const entry = (id: string) => useNodeRegistryStore.getState().getEntry(id);
const row = (id: string) =>
  selectFleetDrones({ nodes: useNodeRegistryStore.getState().nodes, nodeStatuses: {}, now: Date.now() }).find(
    (d) => d.id === id,
  );

function agentRow(id = NODE) {
  useNodeRegistryStore
    .getState()
    .upsertPresence(id, { deviceId: id.slice(5), name: "Alpha", lastHeartbeat: Date.now() }, "local");
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  useDroneManager.getState().clear();
  useNodeRegistryStore.getState().clear();
});
afterEach(() => {
  useDroneManager.getState().clear();
  vi.useRealTimers();
});

describe("a link lost while armed", () => {
  it("keeps the arm state, last position and last heartbeat on the row", async () => {
    agentRow();
    const drone = await connect(NODE, AGENT_LINK);
    drone.heartbeat(true);
    drone.report(POSITION);
    vi.setSystemTime(T0 + 2_000);
    drone.close();

    expect(useDroneManager.getState().drones.has(NODE)).toBe(false);
    expect(entry(NODE)?.lostLink).toMatchObject({
      at: T0 + 2_000,
      armedAtLoss: true,
      armedAt: T0,
      lastHeartbeat: T0,
      lastPosition: { lat: 12.9, lon: 77.6 },
    });
    expect(row(NODE)).toMatchObject({ fcLinkLost: true, armState: "unknown", position: { lat: 12.9 } });
    expect(useDroneStore.getState()).toMatchObject({ armedAt: T0, lastHeartbeat: T0, armState: "unknown" });
  });

  it("ends when a session attaches again, and the flight's clock goes on", async () => {
    agentRow();
    (await connect(NODE, AGENT_LINK)).heartbeat(true);
    const first = await connect(NODE, AGENT_LINK);
    first.heartbeat(true);
    first.close();
    vi.setSystemTime(T0 + 9_000);
    const again = await connect(NODE, AGENT_LINK);
    expect(entry(NODE)?.lostLink).toBeUndefined();
    again.heartbeat(true);
    expect(useDroneStore.getState().armedAt).toBe(entry(NODE)?.fc.armedAt);
    expect(useDroneStore.getState().armedAt).toBeLessThan(T0 + 9_000);
    expect(row(NODE)?.fcLinkLost).toBe(false);
  });

  it("ends when the operator lets the drone go", async () => {
    agentRow();
    const drone = await connect(NODE, AGENT_LINK);
    drone.heartbeat(true);
    drone.close();
    useDroneManager.getState().disconnectDrone(NODE);
    expect(entry(NODE)?.lostLink).toBeUndefined();
    expect(row(NODE)?.fcLinkLost).toBe(false);
    expect(useDroneStore.getState()).toMatchObject({ armedAt: null, lastHeartbeat: 0 });
  });

  it("is not recorded for an intended disconnect", async () => {
    agentRow();
    const drone = await connect(NODE, AGENT_LINK);
    drone.heartbeat(true);
    useDroneManager.getState().disconnectDrone(NODE);
    expect(entry(NODE)?.lostLink).toBeUndefined();
  });

  it("never records 0,0 as the last position", async () => {
    agentRow();
    const drone = await connect(NODE, AGENT_LINK);
    drone.heartbeat(true);
    drone.report({ ...POSITION, lat: 0, lon: 0 });
    drone.close();
    expect(entry(NODE)?.lostLink?.lastPosition).toBeNull();
  });
});

describe("a direct flight controller, which has no agent row", () => {
  it("keeps its row and the operator's selection while it may be flying", async () => {
    const drone = await connect("fc:a", SERIAL_LINK);
    drone.heartbeat(true);
    drone.report(POSITION);
    drone.close();
    expect(useDroneManager.getState().selectedDroneId).toBe("fc:a");
    expect(row("fc:a")).toMatchObject({ fcLinkLost: true, status: "offline" });
    expect(mergeLostDirectFcs([], useNodeRegistryStore.getState().nodes)).toMatchObject([
      { _id: "fc:a", name: "Alpha", fcConnected: false },
    ]);

    useDroneManager.getState().disconnectDrone("fc:a");
    expect(entry("fc:a")).toBeUndefined();
    expect(useDroneManager.getState().selectedDroneId).toBeNull();
  });

  it("leaves with its session when it was disarmed", async () => {
    const drone = await connect("fc:a", SERIAL_LINK);
    drone.heartbeat(false);
    drone.close();
    expect(entry("fc:a")).toBeUndefined();
  });

  it("gives way to the same link connected again under a new id", async () => {
    const drone = await connect("fc:a", SERIAL_LINK);
    drone.heartbeat(true);
    drone.close();
    await connect("fc:b", SERIAL_LINK);
    expect(entry("fc:a")).toBeUndefined();
    expect(useDroneManager.getState().selectedDroneId).toBe("fc:b");
  });
});

describe("looking at another drone and back", () => {
  it("keeps a silent armed drone's arm time and heartbeat", async () => {
    agentRow();
    agentRow("node:lost-2");
    const silent = await connect(NODE, AGENT_LINK);
    silent.heartbeat(true);
    await connect("node:lost-2", { ...AGENT_LINK, url: "ws://192.168.1.51:8765/" });
    vi.setSystemTime(T0 + 20_000);
    useDroneManager.getState().selectDrone("node:lost-2");
    expect(useDroneStore.getState()).toMatchObject({ armedAt: null, lastHeartbeat: 0 });
    useDroneManager.getState().selectDrone(NODE);
    expect(useDroneStore.getState()).toMatchObject({ armedAt: T0, lastHeartbeat: T0 });
  });
});
