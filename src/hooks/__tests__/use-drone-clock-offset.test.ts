/**
 * @license GPL-3.0-only
 *
 * The clock offset is that of the drone whose stamps ride in the video. With a
 * ground station focused that is the drone it relays, never the station.
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  /** Clock error of the agent at each base URL; an absent one does not answer. */
  aheadMs: new Map<string, number>(),
  asked: [] as { url: string; relay: boolean }[],
}));

vi.mock("@/hooks/use-demo-mode", () => ({ useDemoMode: () => false }));
vi.mock("@/lib/agent/client", () => ({
  AgentClient: class {
    constructor(
      readonly url: string,
      _key: string | null,
      readonly opts?: { relay?: boolean },
    ) {}
    async getTime() {
      h.asked.push({ url: this.url, relay: this.opts?.relay ?? false });
      const ahead = h.aheadMs.get(this.url);
      if (ahead === undefined) return null;
      return { time_ns: (performance.timeOrigin + performance.now() + ahead) * 1_000_000 };
    }
  },
}));

import { useDroneClockOffset } from "../use-drone-clock-offset";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useVideoStore } from "@/stores/video-store";

const GROUND = "http://192.168.1.60:8080";
const DRONE = "http://192.168.1.50:8080";
const RELAYED = `${GROUND}/api/v1/ground-station/relay-proxy/drone-1`;

const node = (deviceId: string, hostname: string, profile: string) =>
  ({ deviceId, name: deviceId, hostname, apiKey: "k", profile, pairedAt: 0 }) as never;

function focus(nodeDeviceId: string | null, agentUrl: string | null, relay = false): void {
  useAgentConnectionStore.setState({ nodeDeviceId, agentUrl, apiKey: agentUrl ? "k" : null, relay });
}

function serve(droneId: string | null): void {
  const rows = ["drone-1", "drone-2"].map((device_id, slot) => ({
    slot,
    device_id,
    video_hero: device_id === droneId,
  }));
  useFleetSlotsStore.getState().setGroundSlots("ground-1", rows as never);
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const offset = () => useVideoStore.getState().latency.clockOffsetMs;

beforeEach(() => {
  vi.useFakeTimers();
  h.aheadMs.clear();
  h.asked.length = 0;
  useLocalNodesStore.setState({ nodes: [node("ground-1", GROUND, "ground-station")] });
  serve("drone-1");
});

afterEach(() => {
  cleanup();
  focus(null, null);
  useLocalNodesStore.setState({ nodes: [] });
  useFleetSlotsStore.setState({ byGround: {} });
  vi.useRealTimers();
});

describe("whose clock is measured", () => {
  it("asks the relayed drone, not the ground station that serves its video", async () => {
    h.aheadMs.set(GROUND, -9_000).set(RELAYED, 250);
    focus("ground-1", GROUND);
    renderHook(() => useDroneClockOffset());
    await advance(500);
    expect(h.asked).toEqual([{ url: RELAYED, relay: true }]);
    expect(offset()).toBeCloseTo(250, 0);
  });

  it("asks a paired drone directly even when the station serves its video", async () => {
    h.aheadMs.set(DRONE, 30);
    useLocalNodesStore.setState({
      nodes: [node("ground-1", GROUND, "ground-station"), node("drone-1", DRONE, "drone")],
    });
    focus("ground-1", GROUND);
    renderHook(() => useDroneClockOffset());
    await advance(500);
    expect(h.asked).toEqual([{ url: DRONE, relay: false }]);
    expect(offset()).toBeCloseTo(30, 0);
  });

  it("has no offset while the served drone is unknown", async () => {
    h.aheadMs.set(GROUND, -9_000);
    serve(null);
    focus("ground-1", GROUND);
    renderHook(() => useDroneClockOffset());
    await advance(60_000);
    expect(h.asked).toEqual([]);
    expect(offset()).toBeNull();
  });

  it("drops one drone's offset the moment another drone's video is served", async () => {
    h.aheadMs.set(RELAYED, 250);
    focus("ground-1", GROUND);
    renderHook(() => useDroneClockOffset());
    await advance(500);
    expect(offset()).not.toBeNull();
    act(() => serve("drone-2"));
    expect(offset()).toBeNull();
  });
});

describe("a clock that stops answering", () => {
  it("keeps the last offset through a lost answer and clears it after two minutes", async () => {
    h.aheadMs.set(DRONE, 30);
    focus("drone-1", DRONE);
    renderHook(() => useDroneClockOffset());
    await advance(500);
    h.aheadMs.clear();
    await advance(30_000);
    expect(offset()).toBeCloseTo(30, 0);
    await advance(120_000);
    expect(offset()).toBeNull();
  });

  it("asks again soon while it has no offset yet", async () => {
    focus("drone-1", DRONE);
    renderHook(() => useDroneClockOffset());
    await advance(500);
    expect(offset()).toBeNull();
    h.aheadMs.set(DRONE, 30);
    await advance(5_000);
    expect(offset()).toBeCloseTo(30, 0);
  });
});
