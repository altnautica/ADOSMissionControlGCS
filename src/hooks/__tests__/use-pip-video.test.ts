/**
 * The picture-in-picture player redials a dropped or frozen leg and
 * releases its server-side WHEP session on teardown.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePipVideo } from "@/hooks/use-pip-video";
import { resolveWhepResource } from "@/lib/video/webrtc/whep";

const WHEP = "http://host:8889/ir/whep";
/** One ref for every render, as a component's `useRef` would give. */
const VIDEO_REF = { current: null };

/** Every peer connection the hook created, newest last. */
const peers: FakePeerConnection[] = [];

let decoding = true;
let decoded = 0;
let received = 0;

class FakePeerConnection {
  connectionState: RTCPeerConnectionState = "new";
  iceGatheringState: RTCIceGathererState = "complete";
  localDescription: { sdp: string } | null = null;
  ontrack: ((event: { streams: unknown[] }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;

  constructor() {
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
    this.ontrack?.({ streams: [{}] });
  }
  getReceivers() {
    return [];
  }
  async getStats() {
    received += 50_000;
    if (decoding) decoded += 30;
    const inbound = { type: "inbound-rtp", kind: "video", framesDecoded: decoded, bytesReceived: received };
    return new Map([["v", inbound]]);
  }
  close() {}
  /** Drive a connection-state change the way the browser would. */
  transition(state: RTCPeerConnectionState) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}

const answer = async (_url: string, init?: RequestInit) => {
  if (init?.method === "DELETE") return new Response(null, { status: 200 });
  return new Response("answer", {
    status: 201,
    headers: { Location: "/ir/whep/session-1" },
  });
};
const fetchMock = vi.fn(answer);

describe("usePipVideo", () => {
  beforeEach(() => {
    peers.length = 0;
    decoding = true;
    decoded = 0;
    fetchMock.mockClear();
    vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
  const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");

  it("reports a dropped live leg as lost and reconnects", async () => {
    const { result } = renderHook(() => usePipVideo(WHEP, VIDEO_REF, null));
    await waitFor(() => expect(result.current.status).toBe("live"));
    expect(posts()).toHaveLength(1);

    act(() => peers[0].transition("failed"));
    expect(result.current.status).toBe("lost");

    await waitFor(() => expect(posts()).toHaveLength(2), { timeout: 5000 });
    await waitFor(() => expect(result.current.status).toBe("live"));
    // The dropped attempt released its session before the new one opened.
    expect(deletes()[0][0]).toBe("http://host:8889/ir/whep/session-1");
  });

  it("deletes its WHEP session on teardown, with the pairing key on both calls", async () => {
    const { result, unmount } = renderHook(() => usePipVideo(WHEP, VIDEO_REF, "k-1"));
    await waitFor(() => expect(result.current.status).toBe("live"));
    expect(new Headers(posts()[0][1]?.headers).get("X-ADOS-Key")).toBe("k-1");
    unmount();
    expect(deletes()).toHaveLength(1);
    expect(deletes()[0][0]).toBe("http://host:8889/ir/whep/session-1");
    expect(new Headers(deletes()[0][1]?.headers).get("X-ADOS-Key")).toBe("k-1");
  });

  it("labels a leg frozen when bytes arrive but no frame is decoded, then redials it", async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => usePipVideo(WHEP, VIDEO_REF, null));
      await act(() => vi.advanceTimersByTimeAsync(2_000));
      expect(result.current.status).toBe("live");

      decoding = false;
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      expect(result.current.status).toBe("frozen");
      decoding = true;
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(result.current.status).toBe("live");

      decoding = false;
      await act(() => vi.advanceTimersByTimeAsync(7_000));
      expect(result.current.status).toBe("lost");
      expect(deletes()).toHaveLength(1);
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      expect(posts()).toHaveLength(2);
      expect(result.current.status).toBe("live");
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it("keeps redialling a leg that never came up every 3 s, reading no signal throughout", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(async () => new Response("", { status: 503 }));
      const seen = new Set<string>();
      const { result } = renderHook(() => {
        const pip = usePipVideo(WHEP, VIDEO_REF, null);
        seen.add(pip.status);
        return pip;
      });
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(result.current.status).toBe("error");
      seen.clear();
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(posts()).toHaveLength(21);
      expect([...seen].filter((s) => s !== "error")).toEqual([]);
    } finally {
      fetchMock.mockImplementation(answer);
      cleanup();
      vi.useRealTimers();
    }
  });
});

describe("WHEP session resource", () => {
  it("resolves a relative Location against the POST url", () => {
    expect(resolveWhepResource("/ir/whep/abc", WHEP)).toBe("http://host:8889/ir/whep/abc");
    expect(resolveWhepResource("session/abc", WHEP)).toBe("http://host:8889/ir/session/abc");
    expect(resolveWhepResource("http://other:1/x", WHEP)).toBe("http://other:1/x");
  });
});
