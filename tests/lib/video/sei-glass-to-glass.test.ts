/**
 * @license GPL-3.0-only
 *
 * Camera-to-screen latency from one frame's capture stamp. The stamp is the
 * drone's epoch clock and the presentation time is the page's own timeline, so
 * the figure is right only when both are put on one clock.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  attachSeiTransform,
  bindFrameCallback,
  detachSeiTransform,
} from "@/lib/video/webrtc/sei-transform";
import { resetSessionStateForTest, setVideoElementRef } from "@/lib/video/webrtc/session-state";
import { useVideoStore } from "@/stores/video-store";

const TIME_ORIGIN = 1_760_000_000_000;
const PRESENTED_AT = 5_000;
const DRONE_AHEAD_MS = 40;
const RTP = 90_000;

let postSei: (seiMs: number) => void;
let present: () => void;

beforeEach(() => {
  resetSessionStateForTest();
  vi.spyOn(performance, "timeOrigin", "get").mockReturnValue(TIME_ORIGIN);

  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor() {
      postSei = (seiMs) => this.onmessage?.({ data: { rtpTimestamp: RTP, seiMs, recvMs: 0 } });
    }
    terminate(): void {}
  }
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("RTCRtpScriptTransform", class {});
  attachSeiTransform({
    getReceivers: () => [{ track: { kind: "video" } }],
  } as unknown as RTCPeerConnection);

  let frame: ((now: number, metadata: unknown) => void) | null = null;
  const el = {
    requestVideoFrameCallback: (cb: typeof frame) => {
      frame = cb;
      return 1;
    },
  } as unknown as HTMLVideoElement;
  setVideoElementRef(el);
  bindFrameCallback(el);
  present = () =>
    frame?.(PRESENTED_AT, {
      rtpTimestamp: RTP,
      presentationTime: PRESENTED_AT,
      expectedDisplayTime: PRESENTED_AT,
    });
  useVideoStore.getState().resetLatency();
});

afterEach(() => {
  detachSeiTransform();
  useVideoStore.getState().resetLatency();
  useVideoStore.getState().setClockOffset({ clockOffsetMs: null, clockOffsetUncertaintyMs: null });
  resetSessionStateForTest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The drone's clock when a frame shown now was captured `ms` ago. */
const stampedAgo = (ms: number) => TIME_ORIGIN + PRESENTED_AT + DRONE_AHEAD_MS - ms;

describe("camera-to-screen latency", () => {
  it("measures 120 ms across the drone's epoch clock and the page's timeline", () => {
    useVideoStore.getState().setClockOffset({ clockOffsetMs: DRONE_AHEAD_MS, clockOffsetUncertaintyMs: 2 });
    postSei(stampedAgo(120));
    present();
    expect(useVideoStore.getState().latency.trueG2GMs).toBeCloseTo(120, 3);
  });

  it("takes no sample while the clock offset is unknown", () => {
    useVideoStore.getState().setClockOffset({ clockOffsetMs: null, clockOffsetUncertaintyMs: null });
    postSei(stampedAgo(120));
    present();
    expect(useVideoStore.getState().latency.trueG2GMs).toBeNull();
  });

  it("measures the first frame after a reconnect, on the offset it already had", () => {
    useVideoStore.getState().setClockOffset({ clockOffsetMs: DRONE_AHEAD_MS, clockOffsetUncertaintyMs: 2 });
    useVideoStore.getState().resetLatency();
    postSei(stampedAgo(120));
    present();
    expect(useVideoStore.getState().latency.trueG2GMs).toBeCloseTo(120, 3);
  });
});
