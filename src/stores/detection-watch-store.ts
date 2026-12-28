/**
 * @module stores/detection-watch-store
 * @description Which drones a view in this window shows detections for, by bare
 * device id. A ground station's fleet detection socket makes every drone behind
 * it run its detector, so `VisionDetectionsBridge` opens it only while one of
 * the station's drones is listed here.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

import { deviceIdFromNodeId } from "@/lib/agent/node-id";

interface DetectionWatchState {
  /** How many views show each drone; a drone nobody shows is absent. */
  watched: Readonly<Record<string, number>>;
}

export const useDetectionWatchStore = create<DetectionWatchState>(() => ({ watched: {} }));

function adjust(ids: readonly string[], by: 1 | -1): void {
  if (ids.length === 0) return;
  useDetectionWatchStore.setState((s) => {
    const watched = { ...s.watched };
    for (const id of ids) {
      const count = (watched[id] ?? 0) + by;
      if (count > 0) watched[id] = count;
      else delete watched[id];
    }
    return { watched };
  });
}

/** Say a view shows detections for `droneIds` (node ids or bare device ids)
 * until the returned release runs. */
export function watchDetections(droneIds: readonly string[]): () => void {
  const ids = droneIds.map((id) => deviceIdFromNodeId(id) ?? id);
  adjust(ids, 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    adjust(ids, -1);
  };
}
