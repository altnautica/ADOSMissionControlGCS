/**
 * A dropped video link must never look like a healthy one: `disconnected` is
 * published as degraded, and a link that does not come back is re-dialled. The
 * receiver's jitter buffer starts on the browser's own depth and is only
 * deepened by harm measured on the live session.
 *
 * Driven through the real `startStream` against a fake `RTCPeerConnection`,
 * because the state transitions are not observable from a unit test of the
 * helpers they call.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startStream } from "@/lib/video/webrtc/whep-flow";
import { useVideoStore } from "@/stores/video-store";
import { resetSessionStateForTest } from "@/lib/video/webrtc/session-state";
import { currentJitterTargetMs } from "@/lib/video/webrtc/stats-tracker";
import { closePeerConnection } from "@/lib/video/webrtc-client";

interface FakeReceiver {
  track: { kind: string };
  jitterBufferTarget: number | null;
}

class FakePeerConnection {
  static last: FakePeerConnection | null = null;

  connectionState: RTCPeerConnectionState = "new";
  iceGatheringState: RTCIceGatheringState = "complete";
  localDescription: { sdp: string } | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((event: { streams: MediaStream[] }) => void) | null = null;

  /** Freezes the decoder has reported so far. */
  freezes = 0;
  readonly receiver: FakeReceiver = {
    track: { kind: "video" },
    // `null` is the browser's own "you have not asked for anything" value, so
    // a test that started it at 0 could not distinguish "never applied" from
    // "applied a zero".
    jitterBufferTarget: null,
  };

  constructor() {
    FakePeerConnection.last = this;
  }

  addTransceiver(): void {}

  getReceivers(): RTCRtpReceiver[] {
    return [this.receiver as unknown as RTCRtpReceiver];
  }

  async createOffer(): Promise<{ type: "offer"; sdp: string }> {
    return { type: "offer", sdp: "v=0\r\n" };
  }

  async setLocalDescription(): Promise<void> {
    this.localDescription = { sdp: "v=0\r\n" };
  }

  async setRemoteDescription(): Promise<void> {
    // A real implementation fires ontrack during or just after this.
    this.ontrack?.({ streams: [fakeStream()] });
  }

  addEventListener(): void {}
  removeEventListener(): void {}
  getStats(): Promise<RTCStatsReport> {
    const inbound = { type: "inbound-rtp", kind: "video", freezeCount: this.freezes };
    return Promise.resolve(new Map([["v", inbound]]) as unknown as RTCStatsReport);
  }
  close(): void {
    this.connectionState = "closed";
  }

  /** Drive a connection-state transition the way the browser would. */
  transitionTo(state: RTCPeerConnectionState): void {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}

function fakeStream(): MediaStream {
  const track = { kind: "video", readyState: "live", stop: () => {} };
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
}

const WHEP_URL = "http://192.168.1.50:8080/whep";
const NODE_KEY = "node-api-key";

let originalPc: typeof RTCPeerConnection | undefined;

beforeEach(() => {
  resetSessionStateForTest();
  useVideoStore.setState({ degradedReason: null, degradedSince: null, videoStallSignal: 0 });

  originalPc = globalThis.RTCPeerConnection;
  // The trace of jitter-target writes has to survive the property being set
  // by production code, so the recorder is installed on the prototype's
  // receiver rather than by wrapping the helper.
  globalThis.RTCPeerConnection =
    FakePeerConnection as unknown as typeof RTCPeerConnection;

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Headers({ Location: "/whep/session-1" }),
      text: async () => "v=0\r\na=recvonly\r\n",
    })),
  );
});

afterEach(() => {
  if (originalPc) globalThis.RTCPeerConnection = originalPc;
  vi.unstubAllGlobals();
  resetSessionStateForTest();
});

/** Negotiate once and hand back the connection the flow built. */
async function connect(): Promise<FakePeerConnection> {
  await startStream(WHEP_URL, undefined, NODE_KEY);
  const pc = FakePeerConnection.last;
  expect(pc).not.toBeNull();
  return pc as FakePeerConnection;
}

describe("the receiver's jitter buffer", () => {
  it("starts on the browser's own depth and is deepened when the live session freezes", async () => {
    vi.useFakeTimers();
    try {
      const pc = await connect();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(pc.receiver.jitterBufferTarget).toBeNull();
      expect(currentJitterTargetMs()).toBe(0);
      pc.freezes = 1;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(pc.receiver.jitterBufferTarget).toBe(100);
      expect(currentJitterTargetMs()).toBe(100);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("WHEP on the agent front is authenticated", () => {
  it("sends the node API key on the offer", async () => {
    await connect();
    const fetchMock = vi.mocked(fetch);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(WHEP_URL);
    const headers = init?.headers as Record<string, string>;
    expect(init?.method).toBe("POST");
    expect(headers["X-ADOS-Key"]).toBe(NODE_KEY);
    expect(headers["Content-Type"]).toBe("application/sdp");
  });

  it("deletes the session resource, with the key, when the connection is torn down", async () => {
    const pc = await connect();
    const fetchMock = vi.mocked(fetch);
    closePeerConnection(pc as unknown as RTCPeerConnection);
    const del = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(del?.[0]).toBe("http://192.168.1.50:8080/whep/session-1");
    expect((del?.[1]?.headers as Record<string, string>)["X-ADOS-Key"]).toBe(NODE_KEY);
  });

  it("sends no key to an endpoint that is not an agent", async () => {
    await startStream("http://localhost:8889/gazebo-cam/whep", undefined, null);
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect((init?.headers as Record<string, string>)["X-ADOS-Key"]).toBeUndefined();
  });
});

describe("ICE loss is degraded and recoverable", () => {
  it("publishes a degraded state on disconnected and clears it on reconnect", async () => {
    const pc = await connect();
    expect(useVideoStore.getState().isStreaming).toBe(true);
    expect(useVideoStore.getState().degradedReason).toBeNull();

    pc.transitionTo("disconnected");

    // Observable: a surface can now render the frozen picture AS frozen.
    expect(useVideoStore.getState().degradedReason).toBe("ice-disconnect");
    expect(useVideoStore.getState().degradedSince).not.toBeNull();
    expect(
      useVideoStore.getState().transportHealth["lan-whep"].lastErrorCode,
    ).toBe("ice-disconnect");
    // NOT torn down: the session is still installed and the last frame is
    // still on screen, which is the difference between degraded and failed.
    expect(useVideoStore.getState().isStreaming).toBe(true);

    pc.transitionTo("connected");

    // Recovered on its own, with no page reload and no operator action.
    expect(useVideoStore.getState().degradedReason).toBeNull();
    expect(useVideoStore.getState().degradedSince).toBeNull();
    expect(useVideoStore.getState().transportHealth["lan-whep"].state).toBe("ok");
    expect(useVideoStore.getState().isStreaming).toBe(true);
  });

  it("raises the stall edge when the link does not come back inside the grace window", async () => {
    vi.useFakeTimers();
    try {
      const before = useVideoStore.getState().videoStallSignal;
      const pc = await connect();

      pc.transitionTo("disconnected");
      expect(useVideoStore.getState().videoStallSignal).toBe(before);

      // Still degraded 2.9 s later: no re-cascade yet, ICE may still recover.
      vi.advanceTimersByTime(2_900);
      expect(useVideoStore.getState().videoStallSignal).toBe(before);

      // Past the grace window the session is re-dialled. The retry loop above
      // this is fixed-interval and uncapped, so there is no state a human has
      // to clear.
      vi.advanceTimersByTime(200);
      expect(useVideoStore.getState().videoStallSignal).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("raises the stall edge once when the connection fails outright", async () => {
    vi.useFakeTimers();
    try {
      const pc = await connect();
      const before = useVideoStore.getState().videoStallSignal;
      pc.transitionTo("disconnected");
      pc.transitionTo("failed");
      expect(useVideoStore.getState().videoStallSignal).toBe(before + 1);
      vi.advanceTimersByTime(5_000);
      expect(useVideoStore.getState().videoStallSignal).toBe(before + 1);
      expect(useVideoStore.getState().isStreaming).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not raise the stall edge when the link recovers inside the grace window", async () => {
    vi.useFakeTimers();
    try {
      const before = useVideoStore.getState().videoStallSignal;
      const pc = await connect();

      pc.transitionTo("disconnected");
      vi.advanceTimersByTime(1_000);
      pc.transitionTo("connected");
      vi.advanceTimersByTime(10_000);

      expect(useVideoStore.getState().videoStallSignal).toBe(before);
      expect(useVideoStore.getState().degradedReason).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
