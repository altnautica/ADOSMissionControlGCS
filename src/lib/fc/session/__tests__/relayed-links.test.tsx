/**
 * @license GPL-3.0-only
 *
 * A relayed drone's live link survives a failed poll of its ground station and
 * ends only on evidence; one the operator disconnected stays down until they
 * open the drone again, while one that dropped is dialled again. The pollers
 * reach a station over the address this page last reached it at.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import type { FleetSlotRow } from "@/lib/api/ground-station/types";
import type { Transport } from "@/lib/protocol/types";

const h = vi.hoisted(() => ({
  dial: vi.fn(),
  status: vi.fn(),
  slots: vi.fn(),
}));

vi.mock("@/lib/agent/relayed-mavlink-dial", () => ({ dialRelayedDrone: h.dial }));
vi.mock("@/lib/agent/relayed-status-client", () => ({ fetchRelayedStatus: h.status }));
vi.mock("@/lib/agent/fleet-slots-client", () => ({ fetchFleetSlots: h.slots }));

import { RelayedDroneBridge } from "@/components/dashboard/RelayedDroneBridge";
import { startFcSessions } from "@/lib/fc/session";
import { relayedSessionIsOver } from "@/lib/agent/relayed-sessions";
import { MockProtocol } from "@/mock/mock-protocol";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { fleetMember, fleetTable } from "../../../../../tests/helpers/fleet-member";

const STATION = "gs-1";
const DRONE = "drone-1";
const NODE = `node:${DRONE}`;
const LAN = "http://192.168.1.60:8080";
const read = (...members: FleetMember[]) =>
  act(() => useFleetMembersStore.getState().setGround(STATION, fleetTable(...members)));
/** The drone as the station's fleet table lists it. */
const listed = (over: Partial<FleetMember> = {}) => fleetMember(1, { device_id: DRONE, system_id: 7, ...over });
const TAILNET = "https://gs-1.example.ts.net";

const slot = (over: Partial<FleetSlotRow> = {}): FleetSlotRow => ({
  slot: 1,
  device_id: DRONE,
  paired_at_ms: 0,
  fc_system_id: 7,
  system_id_conflict: false,
  shown: true,
  relay_credential: "held",
  ...over,
});

let closeLink: () => void = () => {};
let stop: () => void = () => {};

async function dialled() {
  const protocol = new MockProtocol();
  const closed = new Set<() => void>();
  protocol.onDisconnect = (cb) => {
    closed.add(cb);
    return () => void closed.delete(cb);
  };
  closeLink = () => [...closed].forEach((cb) => cb());
  const transport: Transport = {
    type: "websocket",
    connect: async () => {},
    disconnect: async () => {},
    send: () => {},
    on: () => {},
    off: () => {},
    isConnected: true,
    canCommand: true,
  };
  const vehicleInfo = await protocol.connect(transport);
  return { protocol, transport, vehicleInfo: { ...vehicleInfo, systemId: 7 }, url: "ws://192.168.1.60:8765/" };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const linked = () => useDroneManager.getState().drones.has(NODE);
const table = () => useFleetSlotsStore.getState().byGround[STATION];

function setNodes(extra: object = {}) {
  useLocalNodesStore.setState({
    nodes: [
      {
        deviceId: STATION,
        name: STATION,
        hostname: LAN,
        apiKey: "k",
        profile: "ground-station",
        pairedAt: 0,
        ...extra,
      } as never,
    ],
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  h.dial.mockReset().mockImplementation(dialled);
  h.status.mockReset().mockResolvedValue({ peers: [], peerCount: 0, generatedAtUnix: 0 });
  h.slots.mockReset().mockResolvedValue([slot()]);
  setNodes();
  read(listed());
  useCommandFleetStore.getState().upsertNodeStatuses([
    { deviceId: STATION, updatedAt: Date.now(), linkedPeers: [{ deviceId: DRONE }] } as never,
  ]);
});

afterEach(() => {
  stop();
  cleanup();
  useDroneManager.getState().clear();
  useNodeRegistryStore.getState().clear();
  useCommandFleetStore.getState().removeNodeStatuses([STATION, DRONE]);
  useFleetSlotsStore.setState({ byGround: {} });
  useFleetMembersStore.setState({ byGround: {} });
  useLocalNodesStore.setState({ nodes: [] });
  useLiveBaseStore.setState({ base: {} });
  useAgentConnectionStore.setState({ nodeDeviceId: null, agentUrl: null });
  vi.useRealTimers();
});

async function linkUp() {
  render(<RelayedDroneBridge />);
  stop = startFcSessions(() => {});
  await advance(11_000);
  expect(linked()).toBe(true);
}

describe("a poll that failed", () => {
  it("keeps the slot table, marked stale, and the link up", async () => {
    await linkUp();
    expect(table()?.stale).toBe(false);
    h.slots.mockResolvedValue(null);
    // The station's own status poll failed with it: its row is gone.
    act(() => useCommandFleetStore.getState().removeNodeStatuses([STATION]));
    await advance(11_000);
    expect(table()).toMatchObject({ stale: true, slots: [{ device_id: DRONE }] });
    expect(linked()).toBe(true);
    expect(h.dial).toHaveBeenCalledTimes(1);

    h.slots.mockResolvedValue([slot()]);
    await advance(6_000);
    expect(table()?.stale).toBe(false);
  });

  it("ends the link once the station says the drone left its fleet", async () => {
    await linkUp();
    read();
    await advance(11_000);
    expect(linked()).toBe(false);
  });
});

describe("an operator's Disconnect", () => {
  it("sticks until the operator opens the drone again", async () => {
    await linkUp();
    act(() => useDroneManager.getState().disconnectDrone(NODE));
    await advance(30_000);
    expect(linked()).toBe(false);
    expect(h.dial).toHaveBeenCalledTimes(1);

    act(() => useAgentConnectionStore.setState({ nodeDeviceId: DRONE }));
    await advance(1_000);
    expect(linked()).toBe(true);
  });

  it("is not what a dropped link gets: that one is dialled again", async () => {
    await linkUp();
    act(() => closeLink());
    expect(linked()).toBe(false);
    await advance(11_000);
    expect(linked()).toBe(true);
    expect(h.dial).toHaveBeenCalledTimes(2);
  });
});

describe("reaching the station", () => {
  it("polls and dials the tailnet address when that is the one that answers", async () => {
    setNodes({ tailnetUrl: TAILNET });
    useLiveBaseStore.setState({ base: { [STATION]: TAILNET } });
    await linkUp();
    expect(h.slots).toHaveBeenCalledWith(TAILNET, "k");
    expect(h.status).toHaveBeenCalledWith(TAILNET, "k");
    expect(h.dial.mock.calls[0][0]).toEqual({ agentUrl: TAILNET, apiKey: "k" });
  });
});

describe("a drone on the station's hotspot", () => {
  const HOTSPOT_NODE = "node:drone-0004";
  it("becomes a node with a flight link through the station, and is never paired", async () => {
    // No radio peer and no slot table: the fleet table alone names it.
    useCommandFleetStore.setState((s) => ({
      nodeStatuses: { ...s.nodeStatuses, [STATION]: { deviceId: STATION, updatedAt: Date.now() } },
    }));
    h.slots.mockResolvedValue(null);
    render(<RelayedDroneBridge />);
    stop = startFcSessions(() => {});
    read(fleetMember(4, { name: "Delta", system_id: 7 }));
    await advance(6_000);

    expect(h.dial).toHaveBeenCalledWith({ agentUrl: LAN, apiKey: "k" }, "drone-0004", undefined);
    expect(useDroneManager.getState().drones.has(HOTSPOT_NODE)).toBe(true);
    expect(useNodeRegistryStore.getState().nodes[HOTSPOT_NODE].presence).toMatchObject({
      name: "Delta",
      reachedVia: `node:${STATION}`,
      sources: ["relayed"],
    });
    expect(useLocalNodesStore.getState().nodes.map((n) => n.deviceId)).toEqual([STATION]);

    // Removed from the fleet: the link and the node go with it.
    read();
    await advance(6_000);
    expect(useDroneManager.getState().drones.has(HOTSPOT_NODE)).toBe(false);
    expect(useNodeRegistryStore.getState().nodes[HOTSPOT_NODE]).toBeUndefined();
  });
});

describe("drones on one system id", () => {
  it("have a flight link each, though the station says they share it", async () => {
    render(<RelayedDroneBridge />);
    stop = startFcSessions(() => {});
    const shared = { system_id: 7, system_id_conflict: true };
    const fleet = Array.from({ length: 24 }, (_, i) => fleetMember(i + 1, shared));
    read(...fleet);
    await advance(6_000);
    const { drones } = useDroneManager.getState();
    expect(fleet.every((m) => drones.has(`node:${m.device_id}`))).toBe(true);
    expect(new Set(h.dial.mock.calls.map((c) => c[1]))).toEqual(new Set(fleet.map((m) => m.device_id)));
  });

  it("gets none from a station that lists no fleet: its stream would be every drone's", async () => {
    useFleetMembersStore.setState({ byGround: {} });
    render(<RelayedDroneBridge />);
    stop = startFcSessions(() => {});
    await advance(11_000);
    expect(h.dial).not.toHaveBeenCalled();
  });
});

describe("what ends an open session", () => {
  const over = (
    members: FleetMember[] | undefined,
    known: { stale?: boolean; direct?: string[]; grounds?: string[]; linkedTo?: string } = {},
  ) =>
    relayedSessionIsOver(DRONE, { groundDeviceId: STATION }, {
      directDeviceIds: new Set(known.direct ?? []),
      groundDeviceIds: new Set(known.grounds ?? [STATION]),
      linkedTo: known.linkedTo,
      systemId: 7,
      fleet: members && { doc: fleetTable(...members), fetchedAt: 0, stale: known.stale ?? false },
    });

  it("is evidence, never a missing reading", () => {
    expect(over([listed()])).toBe(false);
    expect(over(undefined)).toBe(false);
    expect(over([], { stale: true })).toBe(false);
    expect(over([listed({ bearer: "none", system_id: null })])).toBe(false);
    expect(over([listed()], { linkedTo: STATION })).toBe(false);

    expect(over([])).toBe(true);
    expect(over([listed()], { direct: [DRONE] })).toBe(true);
    expect(over([listed()], { grounds: [] })).toBe(true);
    expect(over([listed()], { linkedTo: "gs-2" })).toBe(true);
    // Its flight controller took another id: the session's commands carry the old one.
    expect(over([listed({ system_id: 8 })])).toBe(true);
  });

  it("is never another drone on the same system id", () => {
    const shared = { system_id: 7, system_id_conflict: true };
    expect(over([listed(shared), fleetMember(2, shared)])).toBe(false);
    expect(over([listed({ system_id: null }), fleetMember(2, { system_id: 7 })])).toBe(false);
  });
});
