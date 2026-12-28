/**
 * @license GPL-3.0-only
 *
 * The cockpit's picture when the stream under it goes: the swap follows a
 * drone that changes link, also when its old stream ends first, and a stream
 * that ended is dialled again until one plays.
 */

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/video/webrtc/video-transport-browser", () => import("../../../tests/helpers/stream-swap"));
/** The station's answer to the focus lease. */
const lease = vi.hoisted(() => ({ granted: true }));
vi.mock("@/stores/fleet-focus-store", () => ({
  useFleetFocusLease: (_id: unknown, _ctx: unknown, active: boolean) =>
    active ? { granted: lease.granted, reason: null } : undefined,
}));

import { SWAP_FIRST_FRAME_MS } from "@/lib/video/stream-swap";
import { sessionSnapshot } from "@/lib/video/webrtc/session-state";
import { useVideoStore } from "@/stores/video-store";
import { NEXT_STREAM_MS, useSingletonAgentVideo } from "../use-singleton-agent-video";
import { SWAP_RETRY_MS } from "../use-stream-swap";
import {
  covers,
  FakePeerConnection,
  frame,
  frames,
  GRID,
  installStreamSwapPage,
  MAIN,
  offers,
  openCount,
  run,
  station,
  video,
} from "../../../tests/helpers/stream-swap";

const RTL = "http://192.168.4.1:8080/whep?camera=d03-rtl";

installStreamSwapPage();

/** A surface of a drone its ground station streams, on whichever link. */
function mountDrone(initial: { grid: string; deviceId?: string }) {
  return renderHook(
    ({ grid, deviceId = "drone-0003" }: { grid: string; deviceId?: string }) =>
      useSingletonAgentVideo({
        whepUrl: null,
        transportMode: "auto",
        videoEl: video,
        agentVideoState: "running",
        fleet: { deviceId, ctx: station, grid, main: null },
      }),
    { initialProps: initial },
  );
}

it("follows a drone to the stream of its other link and back, on the first frame each time", async () => {
  const { rerender } = mountDrone({ grid: GRID });
  await run();
  const [wifi] = FakePeerConnection.all;
  rerender({ grid: RTL });
  await run(SWAP_FIRST_FRAME_MS - 100);
  expect(offers()).toEqual(["d03-grid", "d03-rtl"]);
  expect(video.srcObject).toBe(wifi.stream);
  await frame(covers()[0]);
  await frame(video);
  expect(video.srcObject).toBe(FakePeerConnection.all[1].stream);

  rerender({ grid: GRID });
  await run();
  await frame(covers()[0]);
  await frame(video);
  expect(video.srcObject).toBe(FakePeerConnection.all[2].stream);
  expect(openCount()).toBe(1);

  // Another drone is another picture: that one is dialled afresh.
  rerender({ grid: RTL, deviceId: "drone-0004" });
  await run();
  expect(offers()).toEqual(["d03-grid", "d03-rtl", "d03-grid", "d03-rtl"]);
  expect(video.srcObject).toBe(FakePeerConnection.all[3].stream);
  expect(covers()).toHaveLength(0);
});

it("keeps the last picture when the stream ends before the next one is named", async () => {
  const { result, rerender } = mountDrone({ grid: GRID });
  await run();
  const [wifi] = FakePeerConnection.all;
  act(() => wifi.end());
  await run(NEXT_STREAM_MS - 100);
  expect(result.current.bridging).toBe(true);
  expect(video.srcObject).toBe(wifi.stream);
  rerender({ grid: RTL });
  // The first try shows nothing in time; the picture stays through it.
  await run(SWAP_FIRST_FRAME_MS + SWAP_RETRY_MS);
  expect(offers()).toEqual(["d03-grid", "d03-rtl", "d03-rtl"]);
  expect(video.srcObject).toBe(wifi.stream);
  await frame(covers()[0]);
  await frame(video);
  expect(result.current.bridging).toBe(false);
  expect(video.srcObject).toBe(FakePeerConnection.all[2].stream);
  await run(NEXT_STREAM_MS * 4);
  expect(offers()).toHaveLength(3);
});

it("redials the stream that ended when the station names no other", async () => {
  const { result } = mountDrone({ grid: GRID });
  await run();
  act(() => FakePeerConnection.all[0].end());
  await run(NEXT_STREAM_MS);
  expect(offers()).toEqual(["d03-grid", "d03-grid"]);
  expect(result.current).toMatchObject({ bridging: false, state: "connected" });
  expect(video.srcObject).toBe(FakePeerConnection.all[1].stream);
});

interface Drone {
  grid: string | null;
  main: string | null;
  granted?: boolean;
}

/** The cockpit of a drone in focus, with the station's answer to the lease. */
function mountFocused(initial: Drone) {
  return renderHook(
    ({ grid, main, granted = true }: Drone) => {
      lease.granted = granted;
      return useSingletonAgentVideo({
        whepUrl: null,
        transportMode: "auto",
        videoEl: video,
        agentVideoState: grid || main ? "running" : "stopped",
        fleet: { deviceId: "drone-0003", ctx: station, grid, main },
      });
    },
    { initialProps: initial },
  );
}

/** The station answers offers for these streams only. */
function serve(...names: string[]) {
  vi.mocked(fetch).mockImplementation(async (url) => {
    const ok = names.some((name) => String(url).endsWith(name));
    const status = ok ? 201 : 404;
    return { ok, status, headers: new Headers(), text: async () => "v=0\r\n" } as Response;
  });
}

const count = (name: string) => offers().filter((offer) => offer === name).length;
const newest = () => FakePeerConnection.all.at(-1) as FakePeerConnection;

/** Focus granted and `main` on screen. */
async function mountOnMain() {
  const view = mountFocused({ grid: GRID, main: MAIN });
  await run();
  await frame(covers()[0]);
  await frame(video);
  expect(useVideoStore.getState().streamUrl).toBe(MAIN);
  return view;
}

describe("the stream on screen ends", () => {
  it("redials grid although main is wanted, for as long as it takes, with main on top", async () => {
    const { result } = mountFocused({ grid: GRID, main: MAIN });
    await run(SWAP_FIRST_FRAME_MS);
    const [grid] = FakePeerConnection.all;
    serve();
    act(() => grid.end());
    await run(NEXT_STREAM_MS);
    expect(count("d03-grid")).toBe(2);
    // Refused at once each time: a round is the fixed retry wait.
    for (let round = 3; round <= 12; round += 1) {
      await run(3000);
      expect(count("d03-grid")).toBe(round);
    }
    serve("d03-grid", "d03-main");
    await run(3000);
    expect(result.current).toMatchObject({ state: "connected", bridging: false });
    expect(useVideoStore.getState().streamUrl).toBe(GRID);
    expect(offers().at(-1)).toBe("d03-main");
    await frame(covers()[0]);
    expect(useVideoStore.getState().streamUrl).toBe(MAIN);
  });

  it("redials a grid that connected again and ended again", async () => {
    mountFocused({ grid: GRID, main: MAIN });
    await run(SWAP_FIRST_FRAME_MS);
    for (let ends = 1; ends <= 4; ends += 1) {
      const onAir = FakePeerConnection.all.filter((pc) => video.srcObject === pc.stream);
      expect(onAir).toHaveLength(1);
      act(() => onAir[0].end());
      await run(NEXT_STREAM_MS);
      expect(count("d03-grid")).toBe(ends + 1);
    }
  });

  it("plays main when the station has no grid to redial", async () => {
    mountFocused({ grid: GRID, main: MAIN });
    await run(SWAP_FIRST_FRAME_MS);
    serve("d03-main");
    act(() => FakePeerConnection.all[0].end());
    await run(NEXT_STREAM_MS);
    expect(offers().slice(-2)).toEqual(["d03-grid", "d03-main"]);
    await frame(covers()[0]);
    expect(video.srcObject).toBe(newest().stream);
    expect(useVideoStore.getState().streamUrl).toBe(MAIN);
    await run(20_000);
    expect(openCount()).toBe(1);
  });

  it("redials after main ended, granted", async () => {
    await mountOnMain();
    act(() => newest().end());
    await run(NEXT_STREAM_MS);
    expect(offers().at(-1)).toBe("d03-grid");
    expect(video.srcObject).toBe(newest().stream);
    await run(SWAP_RETRY_MS);
    expect(offers().at(-1)).toBe("d03-main");
  });

  it("goes to grid by itself when main ended and focus is refused", async () => {
    const { rerender } = await mountOnMain();
    const main = newest();
    serve();
    act(() => main.end());
    rerender({ grid: GRID, main: MAIN, granted: false });
    await run(SWAP_RETRY_MS * 3);
    expect(count("d03-grid")).toBeGreaterThanOrEqual(4);
    expect(video.srcObject).toBe(main.stream);
    serve("d03-grid");
    await run(SWAP_RETRY_MS);
    await frame(covers()[0]);
    expect(video.srcObject).toBe(newest().stream);
    expect(useVideoStore.getState().streamUrl).toBe(GRID);
  });

  it("takes the new link's always-on stream first, then main, in focus", async () => {
    const { result, rerender } = mountFocused({ grid: RTL, main: RTL });
    await run();
    const [radio] = FakePeerConnection.all;
    act(() => radio.end());
    await run(NEXT_STREAM_MS - 100);
    rerender({ grid: GRID, main: MAIN });
    await run();
    expect(offers()).toEqual(["d03-rtl", "d03-grid"]);
    expect(video.srcObject).toBe(radio.stream);
    await frame(covers()[0]);
    await frame(video);
    expect(useVideoStore.getState().streamUrl).toBe(GRID);
    expect(result.current.bridging).toBe(false);
    expect(offers()).toEqual(["d03-rtl", "d03-grid", "d03-main"]);
    await frame(covers()[0]);
    expect(useVideoStore.getState().streamUrl).toBe(MAIN);
  });

  it("completes that move when React renders in the middle of it", async () => {
    const { rerender } = mountFocused({ grid: RTL, main: RTL });
    await run();
    act(() => newest().end());
    rerender({ grid: GRID, main: MAIN });
    await run();
    const grid = newest();
    // Outside `act`, so the store's update renders at once, as in a browser.
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    frames.get(covers()[0])?.();
    await vi.advanceTimersByTimeAsync(100);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    expect(grid.connectionState).toBe("connected");
    expect(video.srcObject).toBe(grid.stream);
    expect(sessionSnapshot()).toMatchObject({ leases: 1 });
  });

  it("tries both streams of the new link every round, and keeps the last picture", async () => {
    const { rerender } = mountFocused({ grid: RTL, main: RTL });
    await run();
    const [radio] = FakePeerConnection.all;
    serve();
    act(() => radio.end());
    rerender({ grid: GRID, main: MAIN });
    await run(SWAP_RETRY_MS * 4);
    expect(count("d03-grid")).toBe(5);
    expect(count("d03-main")).toBe(5);
    expect(video.srcObject).toBe(radio.stream);
    serve("d03-main");
    await run(SWAP_RETRY_MS);
    await frame(covers()[0]);
    expect(useVideoStore.getState().streamUrl).toBe(MAIN);
  });

  it("moves from Wi-Fi to the radio in focus", async () => {
    const { rerender } = await mountOnMain();
    act(() => newest().end());
    rerender({ grid: RTL, main: RTL });
    await run();
    expect(offers().at(-1)).toBe("d03-rtl");
    await frame(covers()[0]);
    expect(useVideoStore.getState().streamUrl).toBe(RTL);
  });

  it("dials again after the station named no stream for a long while", async () => {
    const { rerender } = mountFocused({ grid: GRID, main: MAIN });
    await run(SWAP_FIRST_FRAME_MS);
    act(() => FakePeerConnection.all[0].end());
    rerender({ grid: null, main: null });
    await run(30_000);
    const before = offers().length;
    rerender({ grid: GRID, main: MAIN });
    await run();
    expect(offers().slice(before)).toEqual(["d03-grid", "d03-main"]);
    expect(video.srcObject).not.toBeNull();
  });

  it("redials on every surface at once, so none rejoins the ended session", async () => {
    const other = document.createElement("video");
    document.body.append(other);
    // Two views in one app, which commits them together.
    renderHook(() => {
      const shared = {
        whepUrl: null,
        transportMode: "auto" as const,
        agentVideoState: "running",
        fleet: { deviceId: "drone-0003", ctx: station, grid: GRID, main: null },
      };
      useSingletonAgentVideo({ ...shared, videoEl: video });
      useSingletonAgentVideo({ ...shared, videoEl: other });
    });
    await run();
    const [frozen] = FakePeerConnection.all;
    // Frozen, not closed: the session still looks joinable.
    act(() => useVideoStore.getState().signalVideoStall());
    await run(NEXT_STREAM_MS);
    expect(offers()).toEqual(["d03-grid", "d03-grid"]);
    expect(frozen.connectionState).toBe("closed");
    expect(video.srcObject).toBe(newest().stream);
    expect(other.srcObject).toBe(newest().stream);
    expect(sessionSnapshot().leases).toBe(2);
  });
});

it("plays main from the start when grid never connects, and keeps trying both", async () => {
  serve();
  mountFocused({ grid: GRID, main: MAIN });
  await run();
  // One round per step: `act` holds the renders back until a step ends.
  for (let round = 0; round < 4; round += 1) await run(3000);
  expect(count("d03-grid")).toBe(5);
  expect(count("d03-main")).toBe(5);
  serve("d03-main");
  await run(3000);
  await frame(covers()[0]);
  expect(video.srcObject).toBe(newest().stream);
  expect(useVideoStore.getState().streamUrl).toBe(MAIN);
});
