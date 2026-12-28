"use client";

/**
 * @module use-agent-video-session
 * @description Independent LAN WHEP session for one Command overview tile.
 * Focused views keep using the singleton VideoFeedCard stack. A tile whose
 * feed drops, freezes, or never came up, keeps dialing for as long as the node
 * reports live video.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { createPlaybackMeter, NO_PLAYBACK_STATS, type PlaybackStats } from "@/lib/video/playback-stats";
import { createWhepPlayer } from "@/lib/video/whep-player";
import type { VideoFeedState } from "@/lib/video/webrtc/video-transport";

/** `frozen`: the last frame is still on screen but no new one arrives. */
export type AgentVideoSessionState = "idle" | "connecting" | "connected" | "frozen" | "failed";

const SESSION_STATE: Record<VideoFeedState, AgentVideoSessionState> = {
  connecting: "connecting",
  live: "connected",
  frozen: "frozen",
  failed: "failed",
};

interface AgentVideoSessionResult {
  state: AgentVideoSessionState;
  error: string | null;
  stats: PlaybackStats;
}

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
  const [stats, setStats] = useState<PlaybackStats>(NO_PLAYBACK_STATS);

  useEffect(() => {
    if (!enabled || !whepUrl || !videoEl) {
      setState("idle");
      setError(null);
      return;
    }
    const meter = createPlaybackMeter();
    const player = createWhepPlayer({
      whepUrl,
      apiKey,
      video: videoEl,
      onChange: (feed) => {
        setState(SESSION_STATE[feed.state]);
        setError(feed.error);
        if (feed.state === "failed") setStats(NO_PLAYBACK_STATS);
      },
      onStats: (sample) => setStats(meter(sample)),
    });
    player.start();
    return () => player.stop();
  }, [apiKey, enabled, videoEl, whepUrl]);

  return { state, error, stats };
}
