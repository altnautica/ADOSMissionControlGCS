/**
 * @module video-wall/tile-alerts
 * @description When a drone's detections deserve a glance. A kind of object
 * that was not in view a moment ago does; the same object frame after frame,
 * or one that flickers, does not. Track ids are not used: a tracker hands out a
 * new one whenever it loses its target.
 * @license GPL-3.0-only
 */

import type { VisionDetectionBatch } from "@/stores/vision-detections-store";

/** Out of view this long, an object is new when it returns. */
const FORGET_MS = 10_000;

/** One drone's watcher. The first batch only sets what is already in view, so
 * opening the wall does not flash every tile. */
export function createDetectionWatch(): (batch: Pick<VisionDetectionBatch, "detections">, now: number) => boolean {
  let seenAt: Map<string, number> | null = null;
  return (batch, now) => {
    const first = seenAt === null;
    const seen = (seenAt ??= new Map<string, number>());
    let isNew = false;
    for (const { classLabel, held } of batch.detections) {
      if (held) continue;
      const last = seen.get(classLabel);
      if (last === undefined || now - last > FORGET_MS) isNew = true;
      seen.set(classLabel, now);
    }
    return isNew && !first;
  };
}
