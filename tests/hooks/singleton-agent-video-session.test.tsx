/**
 * The focused drone's live session outlives one status poll that reports video
 * as not running: such a poll carries no URL, and the session is keyed by its
 * URL. The connection decides when a session ends, so a lost one is redialled,
 * a manual URL included.
 *
 * @license GPL-3.0-only
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const startStream = vi.fn<(url: string) => Promise<MediaStream>>();
const stopStream = vi.fn(async () => {});
const releaseHero = vi.fn();
const acquireHero = vi.fn((_agentUrl: string) => releaseHero);

vi.mock("@/lib/video/webrtc-client", () => ({
  startStream: (url: string) => startStream(url),
  stopStream: () => stopStream(),
}));
vi.mock("@/lib/video/hero-profile-hold", () => ({
  acquireHeroProfile: (agentUrl: string) => acquireHero(agentUrl),
}));

import { useSingletonAgentVideo } from "@/hooks/use-singleton-agent-video";
import type { AgentClient } from "@/lib/agent/client";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useDroneManager } from "@/stores/drone-manager";
import { useVideoStore } from "@/stores/video-store";

const AGENT = "http://192.168.1.50:8080";
const WHEP = `${AGENT}/whep`;
const MANUAL = "http://localhost:8889/sitl/whep";

interface Props {
  whepUrl: string | null;
  state: string;
  manual?: boolean;
}
const RUNNING: Props = { whepUrl: WHEP, state: "running" };
const BLIP: Props = { whepUrl: null, state: "stopped" };

let videoEl: HTMLVideoElement;

function mount(initialProps: Props) {
  return renderHook(
    ({ whepUrl, state, manual }: Props) =>
      useSingletonAgentVideo({
        whepUrl,
        transportMode: "auto",
        videoEl,
        agentVideoState: state,
        forceEnabled: manual,
      }),
    { initialProps },
  );
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  videoEl = { srcObject: null } as unknown as HTMLVideoElement;
  startStream.mockImplementation(async () => ({}) as MediaStream);
  useDroneManager.setState({ selectedDroneId: "node:a" });
  useAgentConnectionStore.setState({
    nodeDeviceId: "a",
    agentUrl: AGENT,
    apiKey: "k",
    client: {} as AgentClient,
  });
});

afterEach(() => {
  cleanup();
  useDroneManager.setState({ selectedDroneId: null });
  useAgentConnectionStore.setState({ nodeDeviceId: null, agentUrl: null, apiKey: null, client: null });
  vi.useRealTimers();
});

describe("a live agent video session", () => {
  it("survives one status poll that reports video as not running", async () => {
    const { result, rerender } = mount(RUNNING);
    await advance(0);
    expect(result.current.state).toBe("connected");

    rerender(BLIP);
    await advance(3_000);
    expect(result.current.state).toBe("connected");
    expect(result.current.whepUrl).toBe(WHEP);
    rerender(RUNNING);
    await advance(0);

    expect(startStream).toHaveBeenCalledTimes(1);
    expect(stopStream).not.toHaveBeenCalled();
    expect(videoEl.srcObject).not.toBeNull();
    // The encoder profile hold belongs to the node, not to the URL.
    expect(acquireHero).toHaveBeenCalledTimes(1);
    expect(releaseHero).not.toHaveBeenCalled();
  });

  it("ends once video stayed off for the whole grace", async () => {
    const { result, rerender } = mount(RUNNING);
    await advance(0);
    rerender(BLIP);
    await advance(9_000);
    expect(result.current.whepUrl).toBeNull();
    expect(stopStream).toHaveBeenCalledTimes(1);
  });

  it("never carries the URL to another node", async () => {
    const { result, rerender } = mount(RUNNING);
    await advance(0);
    // A selection change moves the drone and clears its video in one step.
    act(() => {
      useDroneManager.setState({ selectedDroneId: "node:b" });
      rerender({ whepUrl: null, state: "unknown" });
    });
    await advance(0);

    expect(result.current.whepUrl).toBeNull();
    expect(stopStream).toHaveBeenCalledTimes(1);
    expect(startStream).toHaveBeenCalledTimes(1);
  });

  it("redials a stalled manual URL though the agent reports no video", async () => {
    mount({ whepUrl: MANUAL, state: "unknown", manual: true });
    await advance(0);
    act(() => useVideoStore.getState().signalVideoStall());
    await advance(0);
    expect(startStream.mock.calls).toEqual([[MANUAL], [MANUAL]]);
    // A manual source elsewhere never promotes the drone.
    expect(acquireHero).not.toHaveBeenCalled();
  });

  it("redials a stall raised during a poll gap once video is reported again", async () => {
    const { rerender } = mount(RUNNING);
    await advance(0);
    rerender(BLIP);
    act(() => useVideoStore.getState().signalVideoStall());
    await advance(0);
    expect(startStream).toHaveBeenCalledTimes(1);
    rerender(RUNNING);
    await advance(0);
    expect(startStream).toHaveBeenCalledTimes(2);
  });
});
