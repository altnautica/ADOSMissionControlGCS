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

import { createWhepPlayer } from "@/lib/video/whep-player";
import type { VideoTransport } from "@/lib/video/webrtc/video-transport";

/** Connection state of the inset, so it can show a spinner / NO SIGNAL +
 * retry instead of a silent black rectangle. `frozen` still shows the last
 * frame, but no new one arrives. `lost` is a leg that was live and is being
 * redialled; `error` is one that has not come up yet, redialled as well. */
export type PipVideoStatus = "idle" | "connecting" | "live" | "frozen" | "lost" | "error";

export interface PipVideoState {
  status: PipVideoStatus;
  /** Re-attempt the connection (used by the inset's retry affordance). */
  retry: () => void;
}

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
  const playerRef = useRef<VideoTransport | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!whepUrl || !video) {
      setStatus("idle");
      return;
    }
    let between: PipVideoStatus = "connecting";
    const player = createWhepPlayer({
      whepUrl,
      apiKey,
      video,
      onChange: ({ state }) => {
        // What the inset says until the next picture. It stays the same
        // through each redial, so the words do not flicker.
        if (state === "live") between = "lost";
        else if (state === "failed" && between === "connecting") between = "error";
        setStatus(state === "live" || state === "frozen" ? state : between);
      },
    });
    playerRef.current = player;
    player.start();
    return () => {
      playerRef.current = null;
      player.stop();
    };
  }, [whepUrl, videoRef, apiKey]);

  const retry = useCallback(() => {
    playerRef.current?.stop();
    playerRef.current?.start();
  }, []);
  return { status, retry };
}
