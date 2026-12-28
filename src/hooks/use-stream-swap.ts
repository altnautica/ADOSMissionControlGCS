"use client";

/**
 * @module hooks/use-stream-swap
 * @description Keeps a surface of the shared receive session on the stream a
 * drone should be seen on. The transport cascade connects the always-on stream;
 * while `target` names another one (the full-quality one, or the one of the
 * link the drone has moved to), this moves the picture to it, and back when
 * `target` goes. Every move waits for the next stream's first frame
 * (`video/stream-swap`), so a failed one leaves the picture as it was; it is
 * tried again every {@link SWAP_RETRY_MS} for as long as it is wanted.
 *
 * Another surface may move the shared session first. This one's stream has then
 * ended, so it follows at once instead of at the next try.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { swapStream } from "@/lib/video/stream-swap";
import { useVideoStore } from "@/stores/video-store";

/** The wait after an attempt that showed no frame. */
export const SWAP_RETRY_MS = 5000;

/** What the cascade put on the surface. */
export interface AttachedStream {
  /** The always-on stream, returned to when `target` goes. */
  base: string;
  /** The stream it attached. */
  url: string;
  video: HTMLVideoElement;
}

/** Wait for the next try, or until the shared session plays `url`. */
function untilNextTry(url: string, signal: AbortSignal): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  const done = () => {
    clearTimeout(timer);
    unsubscribe();
    signal.removeEventListener("abort", done);
    resolve();
  };
  const timer = setTimeout(done, SWAP_RETRY_MS);
  const unsubscribe = useVideoStore.subscribe((s, prev) => {
    if (s.streamUrl === url && prev.streamUrl !== url) done();
  });
  signal.addEventListener("abort", done);
  return promise;
}

export function useStreamSwap(
  /** Null while the cascade has nothing connected; a new object per connect. */
  attached: AttachedStream | null,
  target: string | null,
  apiKey: string | null,
  /** Tried before `target` in every round, while the picture has ended and the
   *  station names a new always-on stream: any live picture comes first. */
  first: string | null = null,
): void {
  // Held until this surface's own picture has moved: `first` goes the moment the
  // session does, and acting on that would abort the move that is completing.
  const [latch, setLatch] = useState<{ attached: AttachedStream; url: string } | null>(null);
  if (attached && first !== null && (latch?.attached !== attached || latch.url !== first)) {
    setLatch({ attached, url: first });
  }
  const relief = latch !== null && latch.attached === attached ? latch.url : null;

  /** The cascade's connection, and the stream now on it. */
  const playing = useRef<{ attached: AttachedStream; url: string } | null>(null);
  /** The stream the picture had been moved to when the session was redialled. */
  const lost = useRef<string | null>(null);

  useEffect(() => {
    if (!attached) return;
    const now = { attached, url: attached.url };
    playing.current = now;
    return () => {
      playing.current = null;
      if (now.url !== attached.base) lost.current = now.url;
    };
  }, [attached]);

  useEffect(() => {
    const goal = target ?? attached?.base;
    if (!attached || !goal) return;
    if (playing.current?.url === goal) {
      lost.current = null;
      return;
    }
    const goals = relief !== null && relief !== goal ? [relief, goal] : [goal];
    const controller = new AbortController();
    const { signal } = controller;
    const moveTo = (url: string) =>
      swapStream({
        url,
        apiKey,
        video: attached.video,
        signal,
        onTakeover: () => {
          if (playing.current?.attached !== attached) return false;
          playing.current.url = url;
          return true;
        },
      });
    const run = async () => {
      // It was just playing and the session was lost: give it the same wait.
      if (lost.current === goal) await untilNextTry(goal, signal);
      lost.current = null;
      while (!signal.aborted) {
        for (const url of goals) {
          // A hidden page presents no frames, so an attempt there says nothing.
          if (document.visibilityState === "hidden") break;
          if (await moveTo(url)) {
            setLatch(null);
            return;
          }
          if (signal.aborted) return;
        }
        await untilNextTry(goal, signal);
      }
    };
    void run();
    return () => controller.abort();
  }, [attached, target, relief, apiKey]);
}
