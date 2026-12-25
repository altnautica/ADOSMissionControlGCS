/**
 * A fleet tile's WHEP session presents the node's pairing key on the offer and
 * on the session DELETE: a paired node's front answers an unauthenticated
 * WHEP request with 401.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAgentVideoSession } from "@/hooks/use-agent-video-session";
import { fakeVideo, peers, stubWhepPeer } from "../../../tests/helpers/fake-whep-peer";

const WHEP = "http://192.168.1.50:8080/whep";

const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
  if (init?.method === "DELETE") return new Response(null, { status: 200 });
  return new Response("answer", {
    status: 201,
    headers: { Location: "/whep/session-1?camera=main" },
  });
});

const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");
const keyOf = (init: RequestInit | undefined) => new Headers(init?.headers).get("X-ADOS-Key");

describe("useAgentVideoSession", () => {
  beforeEach(() => {
    stubWhepPeer();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("sends the pairing key on the offer and on the session DELETE", async () => {
    const videoEl = fakeVideo();
    const { result, unmount } = renderHook(() =>
      useAgentVideoSession({ whepUrl: WHEP, apiKey: "k-1", enabled: true, videoEl }),
    );
    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(posts()).toHaveLength(1);
    expect(posts()[0][0]).toBe(WHEP);
    expect(keyOf(posts()[0][1])).toBe("k-1");
    expect(new Headers(posts()[0][1]?.headers).get("Content-Type")).toBe("application/sdp");

    unmount();
    expect(deletes()).toHaveLength(1);
    expect(deletes()[0][0]).toBe("http://192.168.1.50:8080/whep/session-1?camera=main");
    expect(keyOf(deletes()[0][1])).toBe("k-1");
  });

  it("sends no key header when it has none", async () => {
    const videoEl = fakeVideo();
    const { result } = renderHook(() =>
      useAgentVideoSession({ whepUrl: WHEP, apiKey: null, enabled: true, videoEl }),
    );
    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(keyOf(posts()[0][1])).toBeNull();
  });

  it("reports a refused offer with its status", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("", { status: 401 }));
    const videoEl = fakeVideo();
    const { result } = renderHook(() =>
      useAgentVideoSession({ whepUrl: WHEP, apiKey: null, enabled: true, videoEl }),
    );
    await waitFor(() => expect(result.current.state).toBe("failed"));
    expect(result.current.error).toContain("401");
    expect(deletes()).toHaveLength(0);
    // It dials again by itself.
    await waitFor(() => expect(result.current.state).toBe("connected"), { timeout: 5000 });
  });

  it("drops a dead feed's last frame and its session at once, then reconnects", async () => {
    const videoEl = fakeVideo();
    const { result } = renderHook(() =>
      useAgentVideoSession({ whepUrl: WHEP, apiKey: null, enabled: true, videoEl }),
    );
    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(videoEl.srcObject).not.toBeNull();

    act(() => peers[0].transition("failed"));
    expect(result.current.state).toBe("failed");
    expect(videoEl.srcObject).toBeNull();
    expect(peers[0].closed).toBe(true);
    expect(deletes()).toHaveLength(1);

    await waitFor(() => expect(result.current.state).toBe("connected"), { timeout: 5000 });
    expect(posts()).toHaveLength(2);
  });
});
