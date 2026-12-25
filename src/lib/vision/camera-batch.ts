/**
 * @module vision/camera-batch
 * @description One camera's newest detection batch. The engine publishes a
 * batch per (model, camera) and track ids repeat across cameras, so a target is
 * only ever looked up in its own camera's batch.
 *
 * @license GPL-3.0-only
 */

import {
  DETECTION_STALE_MS,
  useVisionDetectionsStore,
  type VisionDetection,
  type VisionDetectionBatch,
} from "@/stores/vision-detections-store";

/** The newest batch from `cameraId` across the drone's per-model streams. */
export function latestForCamera(
  perStream: Record<string, VisionDetectionBatch> | undefined,
  cameraId: string | null,
): VisionDetectionBatch | undefined {
  if (!perStream || cameraId == null) return undefined;
  let best: VisionDetectionBatch | undefined;
  for (const b of Object.values(perStream)) {
    if (b.cameraId === cameraId && (best == null || b.receivedAt > best.receivedAt)) {
      best = b;
    }
  }
  return best;
}

/** What `cameraId` sees now, or null while its feed is stale. */
export function freshDetections(droneId: string, cameraId: string, now: number): VisionDetection[] | null {
  const batch = latestForCamera(useVisionDetectionsStore.getState().streams[droneId], cameraId);
  return batch && now - batch.receivedAt <= DETECTION_STALE_MS ? batch.detections : null;
}
