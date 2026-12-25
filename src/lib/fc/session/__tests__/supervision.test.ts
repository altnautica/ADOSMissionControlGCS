/**
 * @license GPL-3.0-only
 *
 * One rule for every link: whatever carries a flight controller's session, a
 * drop is dialled again, a silent socket is replaced under the open session, an
 * operator's stop sticks, a vehicle that is gone is let go, a refused dial is
 * tried again, and a vehicle that comes back is picked up.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mint = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock("@/lib/api/ground-station/ws-ticket-mint", () => ({ mintWsTicket: mint }));
vi.mock("@/lib/protocol/select-fc-adapter", async () => {
  const { LinkedProtocol } = await import("./fake-link");
  return { createFcAdapter: async () => new LinkedProtocol() };
});

import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { startFcSessions } from "..";
import { dialDirect } from "../direct-link";
import { REDIAL_MS } from "../redial";
import { SILENT_WINDOW_MS } from "../silent-link";
import { FakeSocket, LinkedProtocol, SYSTEM_ID } from "./fake-link";

const STATION = "gs-1";
const DRONE = "drone-1";

const node = (deviceId: string, profile: LocalNode["profile"]): LocalNode => ({
  deviceId,
  name: deviceId,
  hostname: "http://192.168.1.60:8080",
  apiKey: "k",
  profile,
  pairedAt: 0,
});

function presence(source: "local" | "relayed") {
  useNodeRegistryStore
    .getState()
    .upsertPresence(`node:${DRONE}`, { deviceId: DRONE, name: "Alpha", lastHeartbeat: Date.now() }, source);
}

/** A link kind, how it comes up, and what tells it the vehicle is gone. */
const LINKS = [
  {
    kind: "direct",
    id: "fc:a",
    ticketed: false,
    async connect() {
      const { protocol, transport, vehicleInfo, meta } = await dialDirect({
        type: "websocket",
        url: "ws://192.168.1.60:5760",
      });
      useDroneManager.getState().addDrone("fc:a", "Alpha", protocol, transport, vehicleInfo, meta);
    },
    // No node stands behind it: the operator forgets it.
    gone: () => useDroneManager.getState().disconnectDrone("fc:a"),
  },
  {
    kind: "agent",
    id: `node:${DRONE}`,
    ticketed: true,
    async connect() {
      presence("local");
      useCommandFleetStore.getState().upsertNodeStatuses([{ deviceId: DRONE, fcConnected: true, updatedAt: 1 }]);
      useLocalNodesStore.setState({ nodes: [node(DRONE, "drone")] });
    },
    gone: () => useLocalNodesStore.setState({ nodes: [] }),
  },
  {
    kind: "relayed",
    id: `node:${DRONE}`,
    ticketed: true,
    async connect() {
      presence("relayed");
      useCommandFleetStore
        .getState()
        .upsertNodeStatuses([{ deviceId: STATION, updatedAt: 1, linkedPeers: [{ deviceId: DRONE }] } as never]);
      useFleetSlotsStore.getState().setGroundSlots(STATION, [
        {
          slot: 1,
          device_id: DRONE,
          paired_at_ms: 0,
          fc_system_id: SYSTEM_ID,
          system_id_conflict: false,
          video_hero: true,
          relay_credential: "held",
        },
      ]);
      useLocalNodesStore.setState({ nodes: [node(STATION, "ground-station")] });
    },
    gone: () => useFleetSlotsStore.getState().setGroundSlots(STATION, []),
  },
];

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const socket = () => FakeSocket.all.at(-1)!;
const dials = () => FakeSocket.all.length;

describe.each(LINKS)("a $kind link", ({ id, ticketed, connect, gone }) => {
  const session = () => useDroneManager.getState().drones.get(id);
  const lostLink = () => useNodeRegistryStore.getState().getEntry(id)?.lostLink;
  let stop: () => void;
  let tickets: number;
  let spent: Set<string>;
  /** Whether the far end answers dials. */
  let up: boolean;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    FakeSocket.reset();
    tickets = 0;
    spent = new Set();
    up = true;
    mint.mockReset().mockImplementation(async () => `ticket-${++tickets}`);
    // Every ticket opens one socket, and none opens without.
    FakeSocket.gate = ([, ticket]) => {
      if (!up) return false;
      if (!ticketed) return true;
      if (!ticket || spent.has(ticket)) return false;
      spent.add(ticket);
      return true;
    };
    stop = startFcSessions(() => {});
    await connect();
    await pass(0);
    expect(session()).toBeDefined();
    // Flying, so that a lost link must be said on its row.
    LinkedProtocol.last.emitHeartbeat(true, "AUTO");
  });

  afterEach(() => {
    stop();
    useDroneManager.getState().clear();
    useNodeRegistryStore.getState().clear();
    useCommandFleetStore.getState().removeNodeStatuses([STATION, DRONE]);
    useFleetSlotsStore.setState({ byGround: {} });
    useLocalNodesStore.setState({ nodes: [] });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("is dialled again after a drop, its row saying so meanwhile", async () => {
    socket().drop();
    expect(session()).toBeUndefined();
    expect(lostLink()).toMatchObject({ armedAtLoss: true });
    await pass(REDIAL_MS - 1);
    expect(dials()).toBe(1);
    await pass(1);
    expect(session()).toBeDefined();
    expect(lostLink()).toBeUndefined();
    expect(dials()).toBe(2);
  });

  it("replaces a silent socket under the open session", async () => {
    const open = session();
    const first = socket();
    LinkedProtocol.last.goSilent();
    expect(first.readyState).toBe(3);
    await pass(0);
    expect(dials()).toBe(2);
    expect(socket().readyState).toBe(1);
    await pass(REDIAL_MS * 4);
    expect(session()).toBe(open);
    expect(dials()).toBe(2);
  });

  it("gives a silent session up after its window, and still picks the vehicle up on return", async () => {
    const open = session();
    up = false;
    LinkedProtocol.last.goSilent();
    await pass(SILENT_WINDOW_MS - 1);
    expect(session()).toBe(open);
    await pass(REDIAL_MS);
    expect(session()).toBeUndefined();
    expect(lostLink()).toMatchObject({ armedAtLoss: true });

    await pass(60_000);
    expect(session()).toBeUndefined();
    up = true;
    await pass(REDIAL_MS);
    expect(session()).toBeDefined();
    expect(lostLink()).toBeUndefined();
  });

  it("stays down once the operator disconnects it", async () => {
    useDroneManager.getState().disconnectDrone(id);
    await pass(60_000);
    expect(session()).toBeUndefined();
    expect(dials()).toBe(1);
  });

  it("stays down when the operator lets it go between two dials", async () => {
    up = false;
    socket().drop();
    await pass(REDIAL_MS);
    const tried = dials();
    expect(tried).toBeGreaterThan(1);
    useDroneManager.getState().disconnectDrone(id);
    up = true;
    await pass(60_000);
    expect(session()).toBeUndefined();
    expect(dials()).toBe(tried);
    expect(lostLink()).toBeUndefined();
  });

  it("ends with its vehicle, and is not dialled again", async () => {
    gone();
    await pass(60_000);
    expect(session()).toBeUndefined();
    expect(dials()).toBe(1);
  });

  it("stops being dialled when its vehicle goes while the link is down", async () => {
    up = false;
    socket().drop();
    await pass(REDIAL_MS);
    gone();
    await pass(0);
    const tried = dials();
    up = true;
    await pass(60_000);
    expect(session()).toBeUndefined();
    expect(dials()).toBe(tried);
  });

  it("goes on trying while the far end refuses it, at one pace", async () => {
    socket().drop();
    const refusals: number[] = [];
    const opens = FakeSocket.gate;
    if (ticketed) mint.mockImplementation(async () => (refusals.push(Date.now()), null));
    else FakeSocket.gate = () => (refusals.push(Date.now()), false);
    await pass(REDIAL_MS * 20);
    expect(session()).toBeUndefined();
    expect(refusals).toHaveLength(20);
    expect(refusals.slice(1).every((at, i) => at - refusals[i] === REDIAL_MS)).toBe(true);

    mint.mockImplementation(async () => `ticket-${++tickets}`);
    FakeSocket.gate = opens;
    await pass(REDIAL_MS);
    expect(session()).toBeDefined();
  });
});
