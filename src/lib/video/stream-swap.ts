/**
 * @module video/stream-swap
 * @description Moves a surface that plays the shared receive session to another
 * stream of the same drone without the picture going black.
 *
 * The next stream plays on a transparent copy of the surface's `<video>` laid
 * over it, while the shared session keeps the present one. The new connection
 * takes the shared session's place only after it has presented a frame there;
 * the copy covers the surface's own element until that has a frame as well. An
 * attempt that shows no frame in time closes its own connection and leaves
 * everything as it was.
 * @license GPL-3.0-only
 */

import { startStream } from "./webrtc-client";
import { abortable } from "./webrtc-helpers";
import { watchPresentedFrames } from "./webrtc/video-transport-browser";

/** How long the next stream may take to show a frame. */
export const SWAP_FIRST_FRAME_MS = 5000;
/** How long the copy waits for the surface's own element to show a frame. */
const HANDOVER_MS = 1000;

export interface StreamSwapOptions {
  url: string;
  apiKey: string | null;
  video: HTMLVideoElement;
  /** Ends the attempt while the present stream still plays. */
  signal: AbortSignal;
  /** Called as the new stream takes over, in the same task. Returns false when
   *  the surface has let go of the session, which then is not attached. */
  onTakeover: () => boolean;
}

/** The element's next presented frame. */
function nextFrame(video: HTMLVideoElement): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  const stop = watchPresentedFrames(video, () => {
    stop();
    resolve();
  });
  return promise;
}

/** A transparent copy of `video` in the same place, over it. */
function coverOf(video: HTMLVideoElement): HTMLVideoElement {
  const cover = document.createElement("video");
  cover.className = video.className;
  cover.classList.remove("hidden");
  cover.muted = true;
  cover.autoplay = true;
  cover.playsInline = true;
  cover.setAttribute("aria-hidden", "true");
  cover.style.opacity = "0";
  video.after(cover);
  return cover;
}

/** Swap to `url`. Resolves true once it plays, false when it did not. */
export async function swapStream({ url, apiKey, video, signal, onTakeover }: StreamSwapOptions): Promise<boolean> {
  const cover = coverOf(video);
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), SWAP_FIRST_FRAME_MS);
  const attempt = AbortSignal.any([signal, timeout.signal]);
  try {
    const stream = await startStream(url, attempt, apiKey, async (next) => {
      cover.srcObject = next;
      await abortable(nextFrame(cover), attempt);
      cover.style.opacity = "1";
    });
    if (!onTakeover()) return false;
    video.srcObject = stream;
    const handover = Promise.withResolvers<void>();
    setTimeout(handover.resolve, HANDOVER_MS);
    await Promise.race([nextFrame(video), handover.promise]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    cover.srcObject = null;
    cover.remove();
  }
}
