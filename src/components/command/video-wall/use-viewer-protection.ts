/**
 * @module video-wall/use-viewer-protection
 * @description Runs the wall's viewer protection while the wall is mounted: it
 * keeps the priority order current and takes one sample a second, none while
 * the page is hidden.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { subscribeToClock, useClockStore } from "@/stores/clock-store";
import { useWallPlaybackStore } from "./wall-playback-store";

/** `order` is the wall order. The enlarged tile and the first pinned one always
 * play, and are the last to be held back. */
export function useViewerProtection(order: readonly string[], enlargedId: string | null, firstPinned: string | null): void {
  useEffect(() => {
    const always = [...new Set([enlargedId, firstPinned])].filter((id): id is string => id !== null);
    useWallPlaybackStore
      .getState()
      .setPriority([...always, ...order.filter((id) => !always.includes(id))], always.length);
  }, [order, enlargedId, firstPinned]);

  useEffect(() => {
    const stopClock = subscribeToClock();
    const stopSampling = useClockStore.subscribe((s) => {
      if (document.visibilityState !== "hidden") useWallPlaybackStore.getState().sample(s.now);
    });
    return () => {
      stopSampling();
      stopClock();
      useWallPlaybackStore.getState().reset();
    };
  }, []);
}
