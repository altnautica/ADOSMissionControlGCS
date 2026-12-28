/**
 * @license GPL-3.0-only
 *
 * The cockpit's picture through the real session, cascade and swap, against a
 * fake peer connection: full quality takes over on its first frame, a failed
 * attempt costs no picture, and it is tried again by itself for ever.
 */

import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/video/webrtc/video-transport-browser", () => import("../../../tests/helpers/stream-swap"));

import { SWAP_FIRST_FRAME_MS } from "@/lib/video/stream-swap";
import { sessionSnapshot } from "@/lib/video/webrtc/session-state";
import { useVideoStore } from "@/stores/video-store";
import { SWAP_RETRY_MS } from "../use-stream-swap";
import { useVideoTransportCascade } from "../use-video-transport-cascade";
import {
  covers,
  FakePeerConnection,
  frame,
  GRID,
  installStreamSwapPage,
  MAIN,
  offers,
  openCount,
  run,
  station,
  video,
} from "../../../tests/helpers/stream-swap";

installStreamSwapPage();

function mount(initial: { upgradeUrl: string | null; retryKey?: number }) {
  return renderHook(
    ({ upgradeUrl, retryKey = 0 }: { upgradeUrl: string | null; retryKey?: number }) =>
      useVideoTransportCascade({
        agentWhepUrl: GRID,
        upgradeUrl,
        station,
        transportMode: "auto",
        videoEl: video,
        retryKey,
        enabled: true,
        holdMainTier: false,
      }),
    { initialProps: initial },
  );
}

it("keeps the always-on picture until main presents a frame, then hands over", async () => {
  mount({ upgradeUrl: MAIN });
  await run();
  const [grid, main] = FakePeerConnection.all;
  expect(offers()).toEqual(["d03-grid", "d03-main"]);
  expect(video.srcObject).toBe(grid.stream);
  const [cover] = covers();
  expect(cover.style.opacity).toBe("0");

  await run(SWAP_FIRST_FRAME_MS - 100);
  expect(video.srcObject).toBe(grid.stream);
  expect(grid.connectionState).toBe("connected");
  // The session on screen, and with it the stall watchdog, is still grid.
  expect(sessionSnapshot().key).toContain("d03-grid");

  await frame(cover);
  // Covered by the frame already shown until its own element has one too.
  expect(video.srcObject).toBe(main.stream);
  expect(cover.style.opacity).toBe("1");
  expect(covers()).toHaveLength(1);
  expect(grid.connectionState).toBe("closed");
  await frame(video);
  expect(covers()).toHaveLength(0);
  expect(sessionSnapshot()).toMatchObject({ leases: 1 });
  expect(useVideoStore.getState().streamUrl).toBe(MAIN);
});

it("tries main again every 5 s with no cap, and the picture never leaves grid", async () => {
  mount({ upgradeUrl: MAIN });
  await run();
  const [grid] = FakePeerConnection.all;
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    expect(offers().filter((name) => name === "d03-main")).toHaveLength(attempt);
    await run(SWAP_FIRST_FRAME_MS);
    // The attempt gave up: its connection is closed and nothing else changed.
    expect(openCount()).toBe(1);
    expect(covers()).toHaveLength(0);
    expect(video.srcObject).toBe(grid.stream);
    expect(useVideoStore.getState()).toMatchObject({ streamUrl: GRID, isStreaming: true });
    await run(SWAP_RETRY_MS);
  }
  await frame(covers()[0]);
  expect(video.srcObject).toBe(FakePeerConnection.all.at(-1)?.stream);
  await run(SWAP_RETRY_MS * 4);
  expect(offers().filter((name) => name === "d03-main")).toHaveLength(13);
});

it("tries main again after an offer the station refuses", async () => {
  const { rerender } = mount({ upgradeUrl: null });
  await run();
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  rerender({ upgradeUrl: MAIN });
  await run();
  expect(offers()).toEqual(["d03-grid", "d03-main"]);
  expect(openCount()).toBe(1);
  await run(SWAP_RETRY_MS);
  expect(offers()).toEqual(["d03-grid", "d03-main", "d03-main"]);
  await frame(covers()[0]);
  expect(useVideoStore.getState().streamUrl).toBe(MAIN);
});

it("goes back to the always-on stream the same way when focus is refused", async () => {
  const { rerender } = mount({ upgradeUrl: MAIN });
  await run();
  await frame(covers()[0]);
  await frame(video);
  const main = FakePeerConnection.all[1];

  rerender({ upgradeUrl: null });
  await run();
  expect(offers()).toEqual(["d03-grid", "d03-main", "d03-grid"]);
  expect(video.srcObject).toBe(main.stream);
  await frame(covers()[0]);
  expect(video.srcObject).toBe(FakePeerConnection.all[2].stream);
  expect(main.connectionState).toBe("closed");
});

it("waits before it moves to a main that was just lost, then moves by itself", async () => {
  const { rerender } = mount({ upgradeUrl: MAIN });
  await run();
  await frame(covers()[0]);
  await frame(video);
  rerender({ upgradeUrl: MAIN, retryKey: 1 });
  await run();
  expect(offers()).toEqual(["d03-grid", "d03-main", "d03-grid"]);
  await run(SWAP_RETRY_MS);
  expect(offers()).toEqual(["d03-grid", "d03-main", "d03-grid", "d03-main"]);
});

it("moves every surface of the feed, and the last one to close ends the session", async () => {
  const first = mount({ upgradeUrl: MAIN });
  await run();
  await frame(covers()[0]);
  await frame(video);
  const main = FakePeerConnection.all[1];

  // A second surface joins main instead of taking the session back to grid.
  const second = mount({ upgradeUrl: MAIN });
  await run();
  expect(offers()).toEqual(["d03-grid", "d03-main"]);
  first.unmount();
  await run();
  expect(main.connectionState).toBe("connected");
  second.unmount();
  await run();
  expect(openCount()).toBe(0);
});

it("closes a hidden attempt with its surface", async () => {
  const { unmount } = mount({ upgradeUrl: MAIN });
  await run();
  expect(openCount()).toBe(2);
  unmount();
  await run();
  expect(openCount()).toBe(0);
  expect(covers()).toHaveLength(0);
});
