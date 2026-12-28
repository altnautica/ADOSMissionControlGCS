/**
 * @license GPL-3.0-only
 *
 * One socket per ground station carries every drone's detections, open only
 * while a view shows them; a drone no station lists keeps its own socket.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import type { SubscribeOptions } from "@/lib/api/ground-station/ws";

interface Socket {
  opts: SubscribeOptions<unknown>;
  open: boolean;
}
const h = vi.hoisted(() => ({ sockets: [] as unknown[] }));
const sockets = h.sockets as Socket[];

vi.mock("@/lib/api/ground-station/ws", () => ({
  subscribeWebSocket: (opts: SubscribeOptions<unknown>) => {
    const socket: Socket = { opts, open: true };
    sockets.push(socket);
    return () => {
      socket.open = false;
    };
  },
}));

import { VisionDetectionsBridge } from "../VisionDetectionsBridge";
import type { FleetMembers } from "@/lib/api/ground-station/fleet-members";
import { CONTRACT_VERSIONS } from "@/lib/plugins/contracts.generated";
import { useDetectionWatchStore, watchDetections } from "@/stores/detection-watch-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";

const GS = "gs-1";
const FLEET_PATH = "/api/v1/ground-station/fleet/detections/ws";
const IDS = Array.from({ length: 24 }, (_, i) => `drone-${String(i + 1).padStart(4, "0")}`);

const paired = (deviceId: string, hostname: string) => ({ deviceId, name: deviceId, hostname, apiKey: "k" }) as never;
const setMembers = (ids: string[], bearer = "wifi") =>
  act(() =>
    useFleetMembersStore
      .getState()
      .setGround(GS, { members: ids.map((device_id) => ({ device_id, bearer, video: {} })) } as unknown as FleetMembers),
  );
const frame = (deviceId: string, frameId = 1) => ({
  device_id: deviceId,
  batch: { v: CONTRACT_VERSIONS["vision.detection"], camera_id: "main", frame_id: frameId, ts_ms: frameId, detections: [] },
});
const open = () => sockets.filter((s) => s.open);
const batches = () => useVisionDetectionsStore.getState().batches;
const watch = (ids: string[]) => {
  let release = () => {};
  act(() => {
    release = watchDetections(ids);
  });
  return () => act(release);
};

beforeEach(() => {
  sockets.length = 0;
  useVisionDetectionsStore.getState().clear();
  useLocalNodesStore.setState({ nodes: [paired(GS, "http://192.168.4.1:8080")] });
  setMembers(IDS);
});
afterEach(() => {
  cleanup();
  useDetectionWatchStore.setState({ watched: {} });
  useFleetMembersStore.setState({ byGround: {} });
  useLocalNodesStore.setState({ nodes: [] });
  useDroneManager.setState({ selectedDroneId: null });
});

describe("VisionDetectionsBridge", () => {
  it("opens one socket for 24 drones and keeps it while any view is left", () => {
    render(<VisionDetectionsBridge />);
    expect(sockets).toHaveLength(0);

    const releases = IDS.map((id) => watch([`node:${id}`]));
    expect(sockets).toHaveLength(1);
    expect(sockets[0].opts).toMatchObject({
      path: FLEET_PATH,
      scope: "vision.detections",
      ctx: { baseUrl: "http://192.168.4.1:8080", apiKey: "k" },
    });

    // A poll of the member table does not redial.
    setMembers(IDS);
    releases.slice(1).forEach((release) => release());
    expect(sockets).toHaveLength(1);
    expect(open()).toHaveLength(1);

    releases[0]();
    expect(open()).toHaveLength(0);
  });

  it("opens for a drone on any bearer", () => {
    setMembers(IDS, "rtl");
    render(<VisionDetectionsBridge />);
    watch([IDS[0]]);
    expect(open()).toHaveLength(1);
  });

  it("routes a batch to its drone and ignores unknown drones and malformed frames", () => {
    render(<VisionDetectionsBridge />);
    watch(IDS);
    const { onEvent } = sockets[0].opts;
    onEvent(frame(IDS[2], 7));
    expect(Object.keys(batches())).toEqual([`node:${IDS[2]}`]);
    expect(batches()[`node:${IDS[2]}`].frameId).toBe(7);

    const before = batches();
    for (const bad of [
      frame("drone-9999"),
      null,
      [],
      { device_id: IDS[2] },
      { device_id: 3, batch: frame(IDS[2]).batch },
      { device_id: IDS[2], batch: null },
      { device_id: IDS[2], batch: [] },
      { device_id: IDS[2], batch: { detections: [], stale: true } },
      { device_id: IDS[2], batch: { ...frame(IDS[2], 8).batch, detections: "none" } },
    ]) {
      onEvent(bad);
    }
    expect(batches()).toBe(before);
  });

  it("drops a drone that left the fleet, and every drone when the socket closes", () => {
    render(<VisionDetectionsBridge />);
    const release = watch(IDS);
    const { onEvent, onClose } = sockets[0].opts;
    onEvent(frame(IDS[0]));
    onEvent(frame(IDS[1]));
    onClose?.(1006, "");
    setMembers(IDS.slice(1));
    expect(Object.keys(batches())).toEqual([`node:${IDS[1]}`]);
    release();
    const state = useVisionDetectionsStore.getState();
    for (const map of [state.batches, state.streams, state.rateWindows, state.connectionEpochs]) {
      expect(map).toEqual({});
    }
  });

  it("dials the selected drone itself only when no station lists it", () => {
    useLocalNodesStore.setState({
      nodes: [paired(GS, "http://192.168.4.1:8080"), paired(IDS[0], "http://192.168.4.21:8080"), paired("solo", "http://192.168.1.50:8080")],
    });
    useDroneManager.setState({ selectedDroneId: `node:${IDS[0]}` });
    render(<VisionDetectionsBridge />);
    expect(sockets).toHaveLength(0);
    act(() => useDroneManager.setState({ selectedDroneId: "node:solo" }));
    expect(open().map((s) => s.opts.path)).toEqual(["/api/vision/detections/ws"]);
  });
});
