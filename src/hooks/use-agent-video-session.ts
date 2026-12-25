"use client";

/**
 * @module use-agent-video-session
 * @description Independent LAN WHEP session for one Command overview tile.
 * Focused views keep using the singleton VideoFeedCard stack. A tile whose
 * feed drops, freezes, or never came up, keeps dialing for as long as the node
 * reports live video.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createWhepPlayer } from "@/lib/video/whep-player";
import type { VideoFeedState, VideoTransport } from "@/lib/video/webrtc/video-transport";

/** `frozen`: the last frame is still on screen but no new one arrives. */
export type AgentVideoSessionState = "idle" | "connecting" | "connected" | "frozen" | "failed";

const SESSION_STATE: Record<VideoFeedState, AgentVideoSessionState> = {
  connecting: "connecting",
  live: "connected",
  frozen: "frozen",
  failed: "failed",
};

interface AgentVideoSessionStats {
  fps: number;
  bitrateKbps: number;
}

interface AgentVideoSessionResult {
  state: AgentVideoSessionState;
  error: string | null;
  stats: AgentVideoSessionStats;
  /** Dial again now instead of waiting for the next automatic attempt. */
  retry: () => void;
}

const EMPTY_STATS: AgentVideoSessionStats = { fps: 0, bitrateKbps: 0 };

export function useAgentVideoSession({
  whepUrl,
  apiKey,
  enabled,
  videoEl,
}: {
  whepUrl: string | null;
  /** The node's pairing key, sent as `X-ADOS-Key`; null for a keyless URL. */
  apiKey: string | null;
  enabled: boolean;
  videoEl: HTMLVideoElement | null;
}): AgentVideoSessionResult {
  const [state, setState] = useState<AgentVideoSessionState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<AgentVideoSessionStats>(EMPTY_STATS);
  const playerRef = useRef<VideoTransport | null>(null);

  useEffect(() => {
    if (!enabled || !whepUrl || !videoEl) {
      setState("idle");
      setError(null);
      return;
    }
    const player = createWhepPlayer({
      whepUrl,
      apiKey,
      video: videoEl,
      onChange: (feed) => {
        setState(SESSION_STATE[feed.state]);
        setError(feed.error);
        if (feed.state === "failed") setStats(EMPTY_STATS);
      },
      onStats: (rates) =>
        setStats(
          rates
            ? { fps: Math.round(rates.decodedFps ?? 0), bitrateKbps: Math.round(rates.kbps ?? 0) }
            : EMPTY_STATS,
        ),
    });
    playerRef.current = player;
    player.start();
    return () => {
      playerRef.current = null;
      player.stop();
    };
  }, [apiKey, enabled, videoEl, whepUrl]);

  const retry = useCallback(() => {
    playerRef.current?.stop();
    playerRef.current?.start();
  }, []);
  return { state, error, stats, retry };
}
