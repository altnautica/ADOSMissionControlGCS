"use client";

/**
 * @module use-agent-video-session
 * @description Independent LAN WHEP session for one Command overview tile.
 * Focused views keep using the singleton VideoFeedCard stack. A tile whose
 * feed drops, or never came up, keeps dialing with backoff for as long as the
 * node reports live video.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { startWhepPlayer, type WhepPlayer } from "@/lib/video/whep-player";

export type AgentVideoSessionState = "idle" | "connecting" | "connected" | "failed";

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
const TILE_RETRIES = { dropped: Infinity, neverLive: Infinity };

async function videoCounters(pc: RTCPeerConnection): Promise<{ frames: number; bytes: number }> {
  let frames = 0;
  let bytes = 0;
  (await pc.getStats()).forEach((entry) => {
    const stat = entry as RTCInboundRtpStreamStats;
    if (stat.type !== "inbound-rtp" || stat.kind !== "video") return;
    frames = stat.framesDecoded ?? frames;
    bytes = stat.bytesReceived ?? bytes;
  });
  return { frames, bytes };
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
      retries: TILE_RETRIES,
      onState: ({ status, error: reason }) => {
        setState(status === "live" ? "connected" : status === "connecting" ? "connecting" : "failed");
        setError(reason);
      },
    });
    playerRef.current = player;
    return () => {
      playerRef.current = null;
      player.stop();
    };
  }, [apiKey, enabled, videoEl, whepUrl]);

  useEffect(() => {
    if (state !== "connected") return;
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
  }, [state]);

  const retry = useCallback(() => playerRef.current?.retry(), []);
  return { state, error, stats, retry };
}
