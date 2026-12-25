/**
 * The frozen-picture watchdog of the shared receive session counts decoded
 * frames only: a wedged decoder keeps receiving bytes while the last frame
 * stays on screen.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  installSession,
  resetSessionStateForTest,
  setSessionInstalled,
  setSessionTeardown,
} from "@/lib/video/webrtc/session-state";
import { startStatsPolling, stopStatsPolling } from "@/lib/video/webrtc/stats-tracker";
import { useVideoStore } from "@/stores/video-store";

const counters = { framesDecoded: 0, bytesReceived: 0 };
let decoding = true;
let hidden = false;

const pc = {
  connectionState: "connected",
  getReceivers: () => [],
  getStats: async () => {
    counters.bytesReceived += 50_000;
    if (decoding) counters.framesDecoded += 30;
    return new Map([["v", { id: "v", type: "inbound-rtp", kind: "video", ...counters }]]);
  },
} as unknown as RTCPeerConnection;

const video = () => useVideoStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
  counters.framesDecoded = 0;
  counters.bytesReceived = 0;
  decoding = true;
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  resetSessionStateForTest();
  setSessionTeardown(() => {});
  setSessionInstalled(() => {});
  installSession("whep:test", pc, {} as MediaStream);
  useVideoStore.setState({ isStreaming: true, degradedReason: null, degradedSince: null, videoStallSignal: 0 });
  startStatsPolling();
});

afterEach(() => {
  stopStatsPolling();
  resetSessionStateForTest();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("frozen picture watchdog", () => {
  it("degrades after 3 s and redials at 7 s when bytes advance but frames do not", async () => {
    await vi.advanceTimersByTimeAsync(5_000);
    expect(video().degradedReason).toBeNull();

    decoding = false;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(video().degradedReason).toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(video().degradedReason).toBe("no-progress");
    expect(video().isStreaming).toBe(true);
    expect(video().videoStallSignal).toBe(0);

    await vi.advanceTimersByTimeAsync(3_000);
    expect(video().videoStallSignal).toBe(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(video().videoStallSignal).toBe(1);
    expect(video().isStreaming).toBe(false);
    // One redial per stall.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(video().videoStallSignal).toBe(1);
  });

  it("clears the verdict when frames resume before the redial", async () => {
    await vi.advanceTimersByTimeAsync(2_000);
    decoding = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(video().degradedReason).toBe("no-progress");
    decoding = true;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(video().degradedReason).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(video().videoStallSignal).toBe(0);
  });

  it("does not judge a hidden page, nor the time it was hidden", async () => {
    await vi.advanceTimersByTimeAsync(2_000);
    decoding = false;
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(video().degradedReason).toBeNull();

    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(video().degradedReason).toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(video().degradedReason).toBe("no-progress");
    expect(video().videoStallSignal).toBe(0);
  });
});
