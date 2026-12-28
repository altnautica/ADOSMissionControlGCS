/**
 * One drone's agent video against a fake peer connection, for tests of the
 * stream swap through the real session and cascade.
 *
 * Use this module as the factory of
 * `vi.mock("@/lib/video/webrtc/video-transport-browser", ...)`, so that a test
 * presents each frame itself.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import { resetSessionStateForTest } from "@/lib/video/webrtc/session-state";
import { useVideoStore } from "@/stores/video-store";

/** The frame callback registered on each element. */
export const frames = new Map<HTMLVideoElement, () => void>();
export const watchPresentedFrames = (video: HTMLVideoElement, onFrame: () => void) => {
  frames.set(video, onFrame);
  return () => frames.delete(video);
};

export const GRID = "http://192.168.4.1:8080/whep?camera=d03-grid";
export const MAIN = "http://192.168.4.1:8080/whep?camera=d03-main";
export const station = { baseUrl: "http://192.168.4.1:8080", apiKey: "station-key" };

export class FakePeerConnection {
  static all: FakePeerConnection[] = [];
  connectionState: RTCPeerConnectionState = "connected";
  iceGatheringState: RTCIceGatheringState = "complete";
  localDescription = { sdp: "v=0\r\n" };
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((event: { streams: MediaStream[] }) => void) | null = null;
  readonly stream = new MediaStream();
  constructor() {
    const track = { kind: "video", readyState: "live", stop: () => {} } as unknown as MediaStreamTrack;
    this.stream.getVideoTracks = () => [track];
    FakePeerConnection.all.push(this);
  }
  addTransceiver() {}
  getReceivers() {
    return [];
  }
  getSenders() {
    return [];
  }
  async createOffer() {
    return { type: "offer", sdp: "v=0\r\n" };
  }
  async setLocalDescription() {}
  async setRemoteDescription() {
    this.ontrack?.({ streams: [this.stream] });
  }
  addEventListener() {}
  removeEventListener() {}
  /** Decoding: each poll finds more frames than the last. */
  private decoded = 0;
  async getStats() {
    this.decoded += 30;
    return new Map([["v", { type: "inbound-rtp", kind: "video", framesDecoded: this.decoded }]]);
  }
  close() {
    this.connectionState = "closed";
  }
  /** The server ends the stream. */
  end() {
    this.connectionState = "failed";
    this.onconnectionstatechange?.();
  }
}

/** Every WHEP offer so far, as the stream it asked for. */
export const offers = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url, init]) => init?.method === "POST" && String(url).includes("/whep"))
    .map(([url]) => new URL(String(url)).searchParams.get("camera"));
export const openCount = () => FakePeerConnection.all.filter((pc) => pc.connectionState !== "closed").length;
export const run = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The transparent copies laid over the surface's own element. */
export const covers = () => [...document.querySelectorAll("video")].filter((el) => el !== video);

/** The surface's own element, new for each test. */
export let video: HTMLVideoElement;

/** Present a frame on an element. */
export async function frame(el: HTMLVideoElement) {
  await act(async () => {
    frames.get(el)?.();
    await vi.advanceTimersByTimeAsync(0);
  });
}

/** A fresh page, element and station around every test of the file. */
export function installStreamSwapPage(): void {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSessionStateForTest();
    frames.clear();
    FakePeerConnection.all = [];
    useVideoStore.setState({ streamUrl: null, isStreaming: false });
    vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 201, headers: new Headers(), text: async () => "v=0\r\n" })),
    );
    video = document.createElement("video");
    document.body.append(video);
  });
  afterEach(async () => {
    cleanup();
    // Past the hand-over wait, so no copy of one test is left for the next.
    await vi.advanceTimersByTimeAsync(1000);
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
}
