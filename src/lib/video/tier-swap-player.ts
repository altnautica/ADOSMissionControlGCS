/**
 * @module video/tier-swap-player
 * @description Plays one drone's always-on stream (`grid`) and swaps to its
 * full-quality stream (`main`) while it is focused, over two stacked `<video>`
 * elements.
 *
 * A swap never blanks the picture: the next stream plays on the hidden element
 * and takes over in the callback of its first presented frame; only then does
 * the previous stream close. The same swap runs when the drone's stream moves
 * to another name (it changed links).
 *
 * Each stream is a private WHEP player, which redials by itself. On top of
 * that, `main` falls back:
 * - no frame within {@link MAIN_FIRST_FRAME_MS} closes the hidden `main` and
 *   the picture stays on `grid`;
 * - a `main` that froze or failed on screen is replaced by `grid` as soon as
 *   `grid` has a frame;
 * - while focus lasts, `main` is tried again every {@link MAIN_RETRY_MS}.
 * @license GPL-3.0-only
 */

import { createPlaybackMeter, NO_PLAYBACK_STATS, type PlaybackStats } from "./playback-stats";
import type { VideoFeedState, VideoTransport } from "./webrtc/video-transport";
import { createWhepPlayer } from "./whep-player";

/** How long a hidden `main` may take to show a frame. */
export const MAIN_FIRST_FRAME_MS = 5000;
/** The wait before `main` is tried again. */
export const MAIN_RETRY_MS = 5000;

/** Where the full-quality stream stands; `grid` while it is not asked for. */
export type SwapQuality = "grid" | "switching" | "main" | "unavailable";

export interface SwapView {
  /** The visible stream's state, or null while nothing plays. */
  feed: VideoFeedState | null;
  quality: SwapQuality;
}

export interface SwapTarget {
  /** WHEP URL of the always-on stream. */
  grid: string | null;
  /** WHEP URL of the full-quality stream. */
  main: string | null;
  focused: boolean;
}

export interface TierSwapPlayerOptions {
  elements: readonly [HTMLVideoElement, HTMLVideoElement];
  /** The station's key, sent with every offer. */
  apiKey: string | null;
  onView: (view: SwapView) => void;
  /** The visible stream's figures, once a second. */
  onStats: (stats: PlaybackStats) => void;
}

export interface TierSwapPlayer {
  update: (target: SwapTarget) => void;
  stop: () => void;
}

interface Leg {
  url: string;
  element: HTMLVideoElement;
  player: VideoTransport;
  state: VideoFeedState;
}

export function createTierSwapPlayer({ elements, apiKey, onView, onStats }: TierSwapPlayerOptions): TierSwapPlayer {
  let want: SwapTarget = { grid: null, main: null, focused: false };
  /** The visible stream, and the hidden one about to replace it. */
  let front: Leg | null = null;
  let back: Leg | null = null;
  /** `main` gave no picture: stay on `grid` until the retry. */
  let mainBlocked = false;
  /** `main` failed and has shown no frame since. */
  let mainFailed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let view: SwapView = { feed: null, quality: "grid" };

  const publish = () => {
    let quality: SwapQuality = "grid";
    if (want.focused && want.main) {
      if (mainFailed) quality = "unavailable";
      else quality = front?.url === want.main && front.state === "live" ? "main" : "switching";
    }
    const feed = front?.state ?? null;
    if (view.feed === feed && view.quality === quality) return;
    view = { feed, quality };
    onView(view);
  };

  const open = (url: string): Leg => {
    const element = front?.element === elements[0] ? elements[1] : elements[0];
    const meter = createPlaybackMeter();
    const leg: Leg = {
      url,
      element,
      state: "connecting",
      player: createWhepPlayer({
        whepUrl: url,
        apiKey,
        video: element,
        onChange: ({ state }) => onLeg(leg, state),
        onStats: (sample) => {
          const stats = meter(sample);
          if (leg === front) onStats(stats);
        },
      }),
    };
    return leg;
  };

  const closeBack = () => {
    const leg = back;
    back = null;
    leg?.player.stop();
  };

  const closeFront = () => {
    const leg = front;
    front = null;
    if (!leg) return;
    leg.player.stop();
    onStats(NO_PLAYBACK_STATS);
  };

  const show = (leg: Leg) => {
    for (const element of elements) element.style.opacity = element === leg.element ? "1" : "0";
  };

  /** Give the hidden `main` its time to show a frame. */
  const armMainTimeout = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!back || back.url !== want.main) return;
      // A hidden page plays nothing, so its time does not count.
      if (document.visibilityState === "hidden") {
        armMainTimeout();
        return;
      }
      mainBlocked = true;
      mainFailed = true;
      closeBack();
      armMainRetry();
      publish();
    }, MAIN_FIRST_FRAME_MS);
  };

  const armMainRetry = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      mainBlocked = false;
      reconcile();
    }, MAIN_RETRY_MS);
  };

  /** Bring the players in line with what is wanted. */
  function reconcile() {
    const wantMain = want.focused && want.main !== null && !(mainBlocked && want.grid);
    const url = wantMain ? want.main : want.grid;
    if (!url) {
      closeBack();
      // The last picture stays until it stops by itself.
      if (front && front.state !== "live") closeFront();
      publish();
      return;
    }
    if (!front) {
      // The always-on stream is there at once; the full one follows behind it.
      front = open(want.grid ?? url);
      show(front);
      front.player.start();
    }
    if (front?.url === url) {
      closeBack();
    } else if (back?.url !== url) {
      closeBack();
      back = open(url);
      if (wantMain) armMainTimeout();
      back.player.start();
    }
    publish();
  }

  function onLeg(leg: Leg, state: VideoFeedState) {
    if (leg !== front && leg !== back) return;
    leg.state = state;
    if (leg === back) {
      if (state !== "live") return;
      const previous = front;
      front = leg;
      back = null;
      clearTimeout(timer);
      show(leg);
      previous?.player.stop();
      if (mainBlocked) armMainRetry();
    }
    if (leg.url === want.main) {
      if (state === "live") {
        mainBlocked = false;
        mainFailed = false;
      } else if (state !== "connecting" && want.focused && want.grid) {
        mainBlocked = true;
        mainFailed = true;
      }
    }
    reconcile();
  }

  return {
    update(target) {
      if (!target.focused || target.main !== want.main) {
        clearTimeout(timer);
        mainBlocked = false;
        mainFailed = false;
      }
      want = target;
      reconcile();
    },
    stop() {
      clearTimeout(timer);
      closeBack();
      closeFront();
    },
  };
}
