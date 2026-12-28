/**
 * @license GPL-3.0-only
 *
 * The cockpit and the node page play a fleet drone from its ground station:
 * the full-quality stream under a focus lease, the always-on stream when the
 * station refuses it or it does not play.
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RequestContext } from "@/lib/api/ground-station/request";

interface CascadeCall {
  agentWhepUrl: string | null;
  upgradeUrl?: string | null;
  holdMainTier: boolean;
  station?: RequestContext | null;
}
const h = vi.hoisted(() => ({
  calls: [] as unknown[],
  state: "idle",
  focusFleetMember: vi.fn(),
  releaseFleetFocus: vi.fn(),
}));
vi.mock("@/lib/api/ground-station/fleet-members", () => ({
  focusFleetMember: h.focusFleetMember,
  releaseFleetFocus: h.releaseFleetFocus,
}));
vi.mock("@/hooks/use-video-transport-cascade", () => ({
  useVideoTransportCascade: (opts: unknown) => {
    h.calls.push(opts);
    return { state: h.state, activeTransport: "lan-whep", error: null };
  },
}));

import { fleetMember, fleetTable } from "../../../tests/helpers/fleet-member";
import { useResolvedAgentVideo } from "../use-resolved-agent-video";
import { useSingletonAgentVideo } from "../use-singleton-agent-video";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { useVideoStore } from "@/stores/video-store";

const STATION = "ground-0001";
const GRID = "http://192.168.4.1:8080/whep?camera=d03-grid";
const MAIN = "http://192.168.4.1:8080/whep?camera=d03-main";
const drone = fleetMember(3);
const node = (deviceId: string, profile: LocalNode["profile"], hostname: string): LocalNode => ({
  deviceId,
  name: deviceId,
  hostname,
  apiKey: "station-key",
  profile,
  pairedAt: 1,
});

const last = () => h.calls.at(-1) as CascadeCall;
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

function play() {
  return renderHook(() => {
    const source = useResolvedAgentVideo(`node:${drone.device_id}`);
    return useSingletonAgentVideo({
      whepUrl: source.whepUrl,
      transportMode: "auto",
      videoEl: null,
      agentVideoState: source.videoState,
      fleet: source.fleet,
    });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  h.calls.length = 0;
  h.state = "idle";
  h.focusFleetMember.mockReset().mockResolvedValue({ granted: true, reason: null, released: [] });
  h.releaseFleetFocus.mockReset().mockResolvedValue({ released: true });
  useLocalNodesStore.setState({ nodes: [node(STATION, "ground-station", "http://192.168.4.1:8080")] });
  useFleetMembersStore.setState({ byGround: {} });
  useFleetMembersStore.getState().setGround(STATION, fleetTable(drone));
  // What the drone's own agent advertises names the drone's path, which on the
  // station is another picture.
  useVideoStore.setState({ agentVideoState: "running", agentWhepUrl: "http://192.168.4.1:8080/whep" });
});
afterEach(async () => {
  await vi.advanceTimersByTimeAsync(0);
  vi.useRealTimers();
  useVideoStore.setState({ agentVideoState: "unknown", agentWhepUrl: null });
});

it("connects the always-on stream and moves to main under a lease, with no hold on the drone", async () => {
  const { unmount } = play();
  await settle();
  expect(last()).toMatchObject({
    agentWhepUrl: GRID,
    upgradeUrl: MAIN,
    holdMainTier: false,
    station: { baseUrl: "http://192.168.4.1:8080", apiKey: "station-key" },
  });
  expect(h.focusFleetMember).toHaveBeenCalledTimes(1);
  unmount();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.releaseFleetFocus).toHaveBeenCalledTimes(1);
});

it("plays the always-on stream when the station refuses focus", async () => {
  h.focusFleetMember.mockResolvedValue({ granted: false, reason: "Full", released: [] });
  play();
  await settle();
  expect(last()).toMatchObject({ agentWhepUrl: GRID, upgradeUrl: null });
});

it("never dials main as the cascade's own stream, so a failed one costs no picture", async () => {
  const { result, rerender } = play();
  await settle();
  h.state = "failed";
  rerender();
  act(() => result.current.retry());
  expect(h.calls.every((call) => (call as CascadeCall).agentWhepUrl === GRID)).toBe(true);
  expect(last().upgradeUrl).toBe(MAIN);
});

it("leaves a drone paired directly on its own feed", async () => {
  useLocalNodesStore.setState((s) => ({
    nodes: [...s.nodes, node(drone.device_id, "drone", "http://192.168.1.50:8080")],
  }));
  play();
  await settle();
  expect(last()).toMatchObject({ agentWhepUrl: "http://192.168.4.1:8080/whep", holdMainTier: true });
  expect(h.focusFleetMember).not.toHaveBeenCalled();
});

it("leaves a radio drone without streams of its own on the station's selected feed", async () => {
  const video = { ...drone.video, grid_path: null, main_path: null };
  useFleetMembersStore.getState().setGround(STATION, fleetTable({ ...drone, bearer: "rtl", video }));
  play();
  await settle();
  expect(last()).toMatchObject({ agentWhepUrl: "http://192.168.4.1:8080/whep", holdMainTier: true });
});
