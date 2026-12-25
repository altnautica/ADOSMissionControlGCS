/**
 * @license GPL-3.0-only
 *
 * What is the direct links' own: a serial link comes back only on its own port
 * and only as the same aircraft, the operator sees and stops the dialling, and
 * a connect of theirs that reaches the same place supersedes it. The rules it
 * shares with every link are in `supervision.test.ts`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  getKnownPorts: vi.fn<() => Promise<Array<{ port: unknown }>>>(),
  wsConnect: vi.fn<(url: string) => Promise<void>>(),
  closed: vi.fn(),
  /** What the vehicle on a dialled link answers with. */
  vehicle: {} as Record<string, unknown>,
}));

vi.mock("@/lib/serial-port-manager", () => ({
  serialPortManager: { getKnownPorts: h.getKnownPorts },
  matchKnownPort: (ports: Array<{ port: unknown }>) => (ports.length === 1 ? ports[0] : null),
}));

function transportClass(open: Record<string, unknown>) {
  return class {
    readonly isConnected = true;
    readonly canCommand = true;
    disconnect = async () => h.closed();
    send() {}
    on() {}
    off() {}
    constructor() {
      Object.assign(this, open);
    }
  };
}
vi.mock("@/lib/protocol/transport/webserial", () => ({
  WebSerialTransport: transportClass({ type: "webserial", connectToPort: async () => {} }),
}));
vi.mock("@/lib/protocol/transport/websocket", () => ({
  WebSocketTransport: transportClass({ type: "websocket", connect: h.wsConnect }),
}));
vi.mock("@/lib/protocol/select-fc-adapter", async () => {
  const { MockProtocol } = await import("@/mock/mock-protocol");
  return {
    createFcAdapter: async () => {
      const protocol = new MockProtocol();
      const connect = protocol.connect.bind(protocol);
      protocol.connect = async (transport) => ({ ...(await connect(transport)), ...h.vehicle });
      return protocol;
    },
  };
});

import type { ConnectionMeta } from "@/lib/connection-meta";
import { WebSocketTransport } from "@/lib/protocol/transport/websocket";
import type { Transport } from "@/lib/protocol/types";
import { MockProtocol } from "@/mock/mock-protocol";
import { useDroneManager } from "@/stores/drone-manager";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useReconnectStore } from "@/stores/reconnect-store";
import { useSettingsStore } from "@/stores/settings-store";
import { startFcSessions, stopRedialling, type DirectLinkNotice } from "..";
import { REDIAL_MS } from "../redial";

const SERIAL: ConnectionMeta = { type: "serial", baudRate: 57600 };
const WS: ConnectionMeta = { type: "websocket", url: "ws://192.168.1.50:5760" };

const manager = () => useDroneManager.getState();
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const redialling = () => useReconnectStore.getState().entries;
const notices = vi.fn<(notice: DirectLinkNotice) => void>();
let stop: () => void;

/** Connect `id` as the operator does. */
async function connect(id: string, meta: ConnectionMeta, name = "Quad") {
  const transport = new WebSocketTransport() as Transport;
  const protocol = new MockProtocol();
  const vehicleInfo = { ...(await protocol.connect(transport)), ...h.vehicle };
  manager().addDrone(id, name, protocol, transport, vehicleInfo, { ...meta });
}

/** Connect `id`, then lose its link. */
async function dropped(id: string, meta: ConnectionMeta, name?: string) {
  await connect(id, meta, name);
  manager().loseDrone(id);
}

beforeEach(() => {
  vi.useFakeTimers();
  h.getKnownPorts.mockReset().mockResolvedValue([]);
  h.wsConnect.mockReset().mockRejectedValue(new Error("refused"));
  h.closed.mockClear();
  h.vehicle = { systemId: 1 };
  notices.mockClear();
  useSettingsStore.setState({ autoReconnect: true });
  stop = startFcSessions(notices);
});

afterEach(() => {
  stop();
  manager().clear();
  useNodeRegistryStore.getState().clear();
  vi.useRealTimers();
});

describe("a serial link that dropped", () => {
  it("waits for its port for as long as it takes, at a fixed pace", async () => {
    await dropped("fc:a", SERIAL);
    await pass(60 * 60 * 1000);
    expect(h.getKnownPorts).toHaveBeenCalledTimes(1200);
    expect(redialling().get("fc:a")).toMatchObject({ droneName: "Quad", attempts: 1200 });

    h.getKnownPorts.mockResolvedValue([{ port: {} }]);
    await pass(REDIAL_MS);
    expect(manager().drones.get("fc:a")?.name).toBe("Quad");
    expect(redialling().size).toBe(0);
    expect(notices.mock.calls.map(([n]) => n.type)).toEqual(["redialling", "reconnected"]);
  });

  it("refuses the port when another vehicle answers on it", async () => {
    h.vehicle = { systemId: 7 };
    await dropped("fc:a", SERIAL);
    h.getKnownPorts.mockResolvedValue([{ port: {} }]);
    h.vehicle = { systemId: 1 };
    await pass(REDIAL_MS * 3);
    expect(manager().drones.size).toBe(0);
    expect(h.closed).toHaveBeenCalledTimes(3);

    h.vehicle = { systemId: 7 };
    await pass(REDIAL_MS);
    expect(manager().drones.has("fc:a")).toBe(true);
  });

  it("discards a dial that lands after the operator let it go", async () => {
    await dropped("fc:a", SERIAL);
    const ports = Promise.withResolvers<Array<{ port: unknown }>>();
    h.getKnownPorts.mockReturnValue(ports.promise);
    await pass(REDIAL_MS);
    manager().disconnectDrone("fc:a");
    ports.resolve([{ port: {} }]);
    await pass(REDIAL_MS * 10);
    expect(manager().drones.size).toBe(0);
    expect(h.closed).toHaveBeenCalled();
    expect(h.getKnownPorts).toHaveBeenCalledTimes(1);
  });
});

describe("the operator's hand on it", () => {
  it("stops the one they stop, and no other", async () => {
    await dropped("fc:a", WS, "A");
    await dropped("fc:b", { type: "websocket", url: "ws://192.168.1.52:5760" }, "B");
    expect([...redialling().keys()]).toEqual(["fc:a", "fc:b"]);
    stopRedialling("fc:a");
    await pass(REDIAL_MS);
    expect([...redialling().keys()]).toEqual(["fc:b"]);
    expect(h.wsConnect.mock.calls).toEqual([["ws://192.168.1.52:5760"]]);
  });

  it("gives way to their own connect to the same place", async () => {
    await dropped("fc:old", WS);
    await connect("fc:new", WS);
    await pass(REDIAL_MS * 3);
    expect(redialling().size).toBe(0);
    expect(h.wsConnect).not.toHaveBeenCalled();
  });

  it("goes on beside a connect to another place", async () => {
    await dropped("fc:old", WS);
    await connect("fc:new", { type: "websocket", url: "ws://192.168.1.51:5760" });
    expect(redialling().has("fc:old")).toBe(true);
  });

  it("does not dial when they turned reconnecting off", async () => {
    useSettingsStore.setState({ autoReconnect: false });
    await dropped("fc:a", WS);
    await pass(REDIAL_MS * 3);
    expect(h.wsConnect).not.toHaveBeenCalled();
    expect(notices).not.toHaveBeenCalled();
  });

  it("asks for them when the link was Bluetooth", async () => {
    await dropped("fc:a", { type: "ble" });
    expect(notices).toHaveBeenCalledExactlyOnceWith({ type: "needsOperator", id: "fc:a", name: "Quad" });
    expect(redialling().size).toBe(0);
  });
});

it("leaves a session behind an agent to that agent's link", async () => {
  await dropped("node:dev-1", { type: "websocket", url: "ws://192.168.1.50:8765/" });
  await pass(REDIAL_MS * 10);
  expect(redialling().size).toBe(0);
  expect(h.wsConnect).not.toHaveBeenCalled();
});
