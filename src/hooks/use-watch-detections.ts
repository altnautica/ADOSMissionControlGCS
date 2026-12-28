"use client";

/**
 * @module use-watch-detections
 * @description Say that the calling view shows detections for these drones
 * while it is mounted and the page is visible, so the feed that carries them
 * stays open. See `detection-watch-store`.
 * @license GPL-3.0-only
 */

import { useEffect, useSyncExternalStore } from "react";

import { watchDetections } from "@/stores/detection-watch-store";

/** Separates ids in the effect key; no device id contains it. */
const SEPARATOR = "\n";

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** `droneIds`: one node id or bare device id, several, or null for none. The
 * array may be a new one every render. */
export function useWatchDetections(droneIds: string | readonly string[] | null): void {
  const visible = useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState !== "hidden",
    () => false,
  );
  const key = droneIds === null || typeof droneIds === "string" ? (droneIds ?? "") : droneIds.join(SEPARATOR);
  useEffect(() => {
    if (!visible || !key) return;
    return watchDetections(key.split(SEPARATOR));
  }, [visible, key]);
}
