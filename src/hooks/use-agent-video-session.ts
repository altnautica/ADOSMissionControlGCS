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
import { videoCounters } from "@/lib/video/frame-watchdog";
import { startWhepPlayer, type WhepPlayer, type WhepPlayerStatus } from "@/lib/video/whep-player";

/** `frozen`: the last frame is still on screen but no new one arrives. */
export type AgentVideoSessionState = "idle" | "connecting" | "connected" | "frozen" | "failed";

const SESSION_STATE: Record<WhepPlayerStatus, AgentVideoSessionState> = {
  connecting: "connecting",
  live: "connected",
  frozen: "frozen",
  retrying: "failed",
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
const STATS_INTERVAL_MS = 1000;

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
  const playerRef = useRef<WhepPlayer | null>(null);

  useEffect(() => {
    if (!enabled || !whepUrl || !videoEl) {
      setState("idle");
      setError(null);
      return;
    }
    const player = startWhepPlayer({
      whepUrl,
      apiKey,
      videoEl,
      onState: ({ status, error: reason }) => {
        setState(SESSION_STATE[status]);
        setError(reason);
      },
    });
    playerRef.current = player;
    return () => {
      playerRef.current = null;
      player.stop();
    };
  }, [apiKey, enabled, videoEl, whepUrl]);

  const hasPicture = state === "connected" || state === "frozen";
  useEffect(() => {
    if (!hasPicture) return;
    let cancelled = false;
    let last: { frames: number; bytes: number; at: number } | null = null;
    const read = async () => {
      const pc = playerRef.current?.connection();
      if (!pc) return;
      const now = { ...(await videoCounters(pc)), at: performance.now() };
      if (cancelled) return;
      if (last) {
        const elapsed = Math.max(1, now.at - last.at);
        setStats({
          fps: Math.max(0, Math.round(((now.frames - last.frames) * 1000) / elapsed)),
          bitrateKbps: Math.max(0, Math.round(((now.bytes - last.bytes) * 8) / elapsed)),
        });
      }
      last = now;
    };
    void read();
    const timer = setInterval(() => void read(), STATS_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      setStats(EMPTY_STATS);
    };
  }, [hasPicture]);

  const retry = useCallback(() => playerRef.current?.retry(), []);
  return { state, error, stats, retry };
}
