/**
 * @license GPL-3.0-only
 *
 * A drone carried by a ground station is flown through the station's own pilot
 * stream, named by its device id on every frame, whatever MAVLink system ids the
 * fleet uses.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

vi.mock("@/lib/api/ground-station/ws-ticket-mint", () => ({ mintWsTicket: async () => null }));

import { PilotStreamBridge } from "../PilotStreamBridge";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import {
  pilotStreamBlock,
  requestPilotAction,
  sendPilotInput,
  sticksRouteToFc,
} from "@/lib/input/pilot-stream";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { fleetMember, fleetTable } from "../../../../tests/helpers/fleet-member";

class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  bufferedAmount = 0;
  sent: Record<string, unknown>[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.readyState = 3;
  }
  async accept(): Promise<void> {
    this.readyState = FakeSocket.OPEN;
    await act(async () => this.onopen?.(new Event("open")));
  }
}

const GS = "ground-0001";
const paired = (deviceId: string, hostname: string) => ({ deviceId, name: deviceId, hostname, apiKey: "k" }) as never;
const setFleet = (...members: FleetMember[]) =>
  act(() => useFleetMembersStore.getState().setGround(GS, fleetTable(...members)));
const select = (slot: number) =>
  act(() => useDroneManager.setState({ selectedDroneId: nodeIdForDevice(fleetMember(slot).device_id) }));
const selected = () => useDroneManager.getState().selectedDroneId;
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

/** The newest socket once the bridge dialled it. */
async function dialled(count: number): Promise<FakeSocket> {
  await settle();
  expect(FakeSocket.all).toHaveLength(count);
  const ws = FakeSocket.all[count - 1];
  await ws.accept();
  return ws;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  useLocalNodesStore.setState({ nodes: [paired(GS, "http://192.168.4.1:8080")] });
});

afterEach(() => {
  cleanup();
  useFleetMembersStore.setState({ byGround: {} });
  useFleetSlotsStore.setState({ byGround: {} });
  useLocalNodesStore.setState({ nodes: [] });
  useDroneManager.setState({ selectedDroneId: null });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a drone carried by a ground station", () => {
  it("is flown through the station, named on every frame, on either link", async () => {
    setFleet(fleetMember(1), fleetMember(2));
    select(2);
    render(<PilotStreamBridge />);
    const ws = await dialled(1);
    expect(ws.url).toBe("ws://192.168.4.1:8080/api/v1/pilot/stream");
    act(() => void sendPilotInput([0, 0.5, 0, 0], 0));
    expect(ws.sent.map((f) => [f.op, f.target_device])).toEqual([["subscribe", "drone-0002"], ["input", "drone-0002"]]);

    // Another link, and a station that lists it before hearing it again: the
    // same stream.
    setFleet(fleetMember(1), fleetMember(2, { bearer: "rtl" }));
    setFleet(fleetMember(1), fleetMember(2, { bearer: "rtl", system_id: null }));
    await settle();
    expect(FakeSocket.all).toHaveLength(1);
    expect(pilotStreamBlock(selected())).toBeNull();
  });

  it("keeps its stream while ids are shared, change hands or are not heard", async () => {
    setFleet(fleetMember(1), fleetMember(2));
    select(1);
    render(<PilotStreamBridge />);
    const ws = await dialled(1);
    const shared = { system_id: 1, system_id_conflict: true };
    setFleet(fleetMember(1, shared), fleetMember(2, shared));
    setFleet(fleetMember(1, { system_id: null }), fleetMember(2, { system_id: 1 }));
    // A read of the station that fails changes nothing.
    act(() => useFleetMembersStore.getState().setGround(GS, null));
    await settle();
    expect(FakeSocket.all).toHaveLength(1);
    void requestPilotAction("rth");
    expect(ws.sent.at(-1)).toMatchObject({ op: "action", name: "rth", target_device: "drone-0001" });
  });

  it("releases the drone flown until now before the next one is named", async () => {
    setFleet(fleetMember(1), fleetMember(2));
    select(1);
    render(<PilotStreamBridge />);
    const one = await dialled(1);
    act(() => void sendPilotInput([0, 0.5, 0, 0], 0));
    select(2);
    expect(one.sent.slice(-2).map((f) => [f.op, f.target_device])).toEqual([["release", "drone-0001"], ["bye", "drone-0001"]]);
    const two = await dialled(2);
    expect(two.sent).toMatchObject([{ op: "subscribe", target_device: "drone-0002" }]);
  });

  it("gets nothing through a station that lists no fleet, and an action says why", async () => {
    act(() =>
      useFleetSlotsStore.getState().setGroundSlots(GS, [
        {
          slot: 7,
          device_id: "drone-0007",
          paired_at_ms: 0,
          fc_system_id: 7,
          system_id_conflict: false,
          shown: true,
          relay_credential: "held",
        },
      ]),
    );
    select(7);
    render(<PilotStreamBridge />);
    await settle();
    expect(FakeSocket.all).toHaveLength(0);
    expect(await requestPilotAction("arm")).toEqual({ ok: false, err: "target_unknown" });
    expect(sendPilotInput([0, 1, 0, 0], 0)).toBe(false);
    // Not a direct link either: the sticks have no other way out.
    expect(sticksRouteToFc(selected())).toBe(false);

    setFleet(fleetMember(7));
    await dialled(1);
    expect(pilotStreamBlock(selected())).toBeNull();
  });

  it("paired with this browser is flown at its own agent and named nowhere", async () => {
    setFleet(fleetMember(1));
    act(() =>
      useLocalNodesStore.setState({
        nodes: [paired(GS, "http://192.168.4.1:8080"), paired("drone-0001", "http://192.168.4.21:8080")],
      }),
    );
    select(1);
    render(<PilotStreamBridge />);
    const ws = await dialled(1);
    expect(ws.url).toBe("ws://192.168.4.21:8080/api/v1/pilot/stream");
    void requestPilotAction("pause");
    expect(ws.sent).toMatchObject([{ op: "action", name: "pause" }]);
    expect("target_device" in ws.sent[0]).toBe(false);
  });
});
