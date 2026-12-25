/**
 * A WHEP peer connection and `<video>` for tests of the private players: the
 * peer connects on every answer and keeps receiving bytes, and the element
 * presents a frame every 20 ms while the newest peer's decoder runs.
 *
 * @license GPL-3.0-only
 */

import { vi } from "vitest";

/** Every peer connection created since the last reset, newest last. */
export const peers: FakePeerConnection[] = [];

/** Whether the decoder makes frames; bytes arrive either way. */
export const decoder = { running: true };

const FRAME_MS = 20;

class FakePeerConnection extends EventTarget {
  closed = false;
  connectionState: RTCPeerConnectionState = "new";
  iceConnectionState: RTCIceConnectionState = "new";
  iceGatheringState: RTCIceGatheringState = "complete";
  localDescription: { sdp: string } | null = null;
  ontrack: unknown = null;
  private bytes = 0;

  constructor() {
    super();
    peers.push(this);
  }
  addTransceiver() {}
  async createOffer() {
    return { type: "offer", sdp: "offer" };
  }
  async setLocalDescription(desc: { sdp: string }) {
    this.localDescription = desc;
  }
  async setRemoteDescription() {
    this.connectionState = "connected";
  }
  getReceivers() {
    return [];
  }
  async getStats() {
    this.bytes += 50_000;
    return new Map([["v", { type: "inbound-rtp", kind: "video", bytesReceived: this.bytes }]]);
  }
  close() {
    this.closed = true;
  }
  /** Drive a connection-state change the way the browser would. */
  transition(state: RTCPeerConnectionState) {
    this.connectionState = state;
    this.dispatchEvent(new Event("connectionstatechange"));
  }
}

/** The test DOM's own `MediaStream` holds no tracks. */
class FakeMediaStream {
  private readonly tracks = new Set<unknown>();
  getTracks() {
    return [...this.tracks];
  }
  addTrack(track: unknown) {
    this.tracks.add(track);
  }
  removeTrack(track: unknown) {
    this.tracks.delete(track);
  }
}

/** Put the fakes in place for one test, with a running decoder; undone by
 *  `vi.unstubAllGlobals()`. */
export function stubWhepPeer(): void {
  peers.length = 0;
  decoder.running = true;
  vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
  vi.stubGlobal("MediaStream", FakeMediaStream);
}

/** A `<video>` showing the newest peer. */
export function fakeVideo(): HTMLVideoElement {
  return {
    srcObject: null,
    videoWidth: 1280,
    videoHeight: 720,
    requestVideoFrameCallback(cb: (now: number) => void) {
      const timer = setInterval(() => {
        const pc = peers.at(-1);
        if (!decoder.running || pc?.connectionState !== "connected" || pc.closed) return;
        clearInterval(timer);
        cb(performance.now());
      }, FRAME_MS);
      return timer;
    },
    cancelVideoFrameCallback(handle: ReturnType<typeof setInterval>) {
      clearInterval(handle);
    },
  } as unknown as HTMLVideoElement;
}
