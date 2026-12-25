"use client";

/**
 * @module use-shown-designation
 * @description The target to show as designated on a drone: the one a fresh
 * `follow.state` reports, whichever window or operator picked it, else the one
 * this window designated. A reload or a second screen so shows who is being
 * followed. The host designation itself is left alone.
 *
 * @license GPL-3.0-only
 */

import { msSince } from "@/components/cockpit/band/format";
import { useFollowStateEntry } from "@/hooks/use-nav-feed";
import { PRIMARY_CAMERA_ID } from "@/lib/agent/detection-demand";
import { useClockTick } from "@/lib/agent/freshness";
import { followedTrack } from "@/lib/hud/target-pick";
import { FOLLOW_STALE_MS } from "@/stores/nav-stream-store";
import { useSelectedTargetStore, type SelectedTarget } from "@/stores/selected-target-store";

const NO_BOX = { x: 0, y: 0, width: 0, height: 0 };

/** @param fallbackCameraId the camera the video shows, for a follow that names
 *   none. */
export function useShownDesignation(droneId: string, fallbackCameraId: string | null | undefined): SelectedTarget | null {
  useClockTick();
  const own = useSelectedTargetStore((s) => (s.designated?.droneId === droneId ? s.designated : null));
  const entry = useFollowStateEntry(droneId);
  const fresh = entry && msSince(entry.receivedAt) <= FOLLOW_STALE_MS ? entry.data : null;
  const followed = followedTrack(fresh, own?.cameraId ?? fallbackCameraId ?? PRIMARY_CAMERA_ID);
  if (!followed || (own?.trackId === followed.trackId && own.cameraId === followed.cameraId)) return own;
  return { droneId, ...followed, bbox: NO_BOX, classLabel: "", confidence: 0 };
}
