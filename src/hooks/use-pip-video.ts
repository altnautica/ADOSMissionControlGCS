/**
 * @module hooks/use-pip-video
 * @description The cockpit picture-in-picture inset's own WHEP playback. The
 * main cockpit feed is the *shared* receive session in
 * `video/webrtc/session-state`, which holds one stream at a time: acquiring a
 * different stream through it displaces the first. Showing two streams at once
 * takes two connections, and this hook owns the second.
 *
 * Only the `concurrent` switch mechanism (N addressable WHEP paths) supports
 * PiP; a single-encoder `switchable` node has just one live stream. In demo
 * mode the inset uses the synthetic canvas feed instead of this hook.
 *
 * @license GPL-3.0-only
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { startWhepPlayer, type WhepPlayer } from "@/lib/video/whep-player";

/** Connection state of the inset, so it can show a spinner / NO SIGNAL +
 * retry instead of a silent black rectangle. `lost` is a live leg that dropped
 * and is being re-established automatically. */
export type PipVideoStatus = "idle" | "connecting" | "live" | "lost" | "error";

export interface PipVideoState {
  status: PipVideoStatus;
  /** Re-attempt the connection (used by the inset's retry affordance). */
  retry: () => void;
}

/**
 * A leg that was live reconnects by itself this many times. One that never
 * came up waits for the operator: the camera it names may not exist.
 */
const PIP_RETRIES = { dropped: 5, neverLive: 0 };

/**
 * Drive a `<video>` element from a WHEP endpoint with a private connection. A
 * null `whepUrl` (or unmount) takes it down and releases the server-side WHEP
 * session. `apiKey` is the node's pairing key, sent as `X-ADOS-Key` on the
 * offer and on the session DELETE.
 */
export function usePipVideo(
  whepUrl: string | null,
  videoRef: React.RefObject<HTMLVideoElement | null>,
  apiKey: string | null,
): PipVideoState {
  const [status, setStatus] = useState<PipVideoStatus>("idle");
  const playerRef = useRef<WhepPlayer | null>(null);

  useEffect(() => {
    if (!whepUrl) {
      setStatus("idle");
      return;
    }
    let wasLive = false;
    const player = startWhepPlayer({
      whepUrl,
      apiKey,
      videoEl: videoRef.current,
      audio: true,
      retries: PIP_RETRIES,
      onState: ({ status: next }) => {
        if (next === "live") wasLive = true;
        setStatus(
          next === "live" ? "live" : next === "failed" ? "error" : wasLive ? "lost" : "connecting",
        );
      },
    });
    playerRef.current = player;
    return () => {
      playerRef.current = null;
      player.stop();
    };
  }, [whepUrl, videoRef, apiKey]);

  const retry = useCallback(() => playerRef.current?.retry(), []);
  return { status, retry };
}
