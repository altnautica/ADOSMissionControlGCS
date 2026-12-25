/**
 * A half-open node must not hold a dial for the browser's own multi-minute
 * limit: the WHEP offer gives up after 8 s and the WebSocket ticket mint after
 * 3 s.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mintWsTicket } from "@/lib/api/ground-station/ws-ticket-mint";
import { resetSessionStateForTest } from "@/lib/video/webrtc/session-state";
import { startStream } from "@/lib/video/webrtc/whep-flow";
import { useVideoStore } from "@/stores/video-store";

const NODE = "http://192.168.1.50:8080";

class FakePeerConnection {
  connectionState = "new";
  iceGatheringState = "complete";
  localDescription = { sdp: "v=0" };
  addTransceiver() {}
  async createOffer() {
    return { type: "offer", sdp: "v=0" };
  }
  async setLocalDescription() {}
  getReceivers() {
    return [];
  }
  getSenders() {
    return [];
  }
  close() {}
}

beforeEach(() => {
  vi.useFakeTimers();
  resetSessionStateForTest();
  // The platform timeout does not follow the fake clock.
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(new DOMException("timed out", "TimeoutError")), ms);
    return ctrl.signal;
  });
  vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
  // A socket that accepts the request and never answers.
  vi.stubGlobal(
    "fetch",
    (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** How `work` stands after `ms` more. */
async function outcomeAfter(work: Promise<unknown>, ms: number): Promise<string> {
  let outcome = "pending";
  work.then(
    () => (outcome = "done"),
    () => (outcome = "failed"),
  );
  await vi.advanceTimersByTimeAsync(ms);
  return outcome;
}

describe("a node that never answers", () => {
  it("fails the WHEP offer after 8 s, naming the exchange", async () => {
    const dial = startStream(`${NODE}/whep`, undefined, "k");
    expect(await outcomeAfter(dial, 7_900)).toBe("pending");
    expect(await outcomeAfter(dial, 200)).toBe("failed");
    expect(useVideoStore.getState().transportHealth["lan-whep"].lastErrorCode).toBe("sdp-exchange-timeout");
  });

  it("fails the ticket mint after 3 s", async () => {
    const mint = mintWsTicket({ baseUrl: NODE, apiKey: "k" }, "pilot.control");
    expect(await outcomeAfter(mint, 2_900)).toBe("pending");
    expect(await outcomeAfter(mint, 200)).toBe("failed");
  });
});
