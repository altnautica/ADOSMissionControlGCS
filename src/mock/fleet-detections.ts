/**
 * @module mock/fleet-detections
 * @description Boxes for every demo drone a view shows at once: the wall, the
 * Links page. It feeds only the drones listed in `detection-watch-store`, as a
 * real ground station detects only while somebody watches, and leaves the drone
 * on the cockpit to its own scripted stream (`mock-detections`).
 * @license GPL-3.0-only
 */

import { nodeIdForDevice } from "@/lib/agent/node-id";
import { useDetectionWatchStore } from "@/stores/detection-watch-store";
import { useVisionDetectionsStore, type VisionDetection } from "@/stores/vision-detections-store";
import { mockDetectionStream, VISION_OFF_DEMO_DRONE } from "./mock-detections";
import { FRAME_HEIGHT, FRAME_WIDTH } from "./mock-hud-script";
import { BEACON_SLOTS } from "./swarm-fleet";

/** Five a second: half a real drone's rate, times up to 24 drones here. */
const TICK_MS = 200;
/** How long one thing stays in a drone's view before another takes its place. */
const SCENE_S = 90;

const CLASSES = ["person", "car", "truck", "bicycle"] as const;

/** What a drone sees at `tSec`: one to three things drifting slowly across. */
function scene(slot: number, tSec: number): VisionDetection[] {
  return Array.from({ length: 1 + (slot % 3) }, (_, i) => {
    const seed = slot * 3 + i;
    // Slots and things change at different moments.
    const age = tSec + seed * 11;
    const width = 46 + (seed % 4) * 18;
    const height = width * (seed % 2 === 0 ? 1.5 : 0.7);
    const drift = (span: number, periodS: number) => (0.5 + 0.4 * Math.sin(age / periodS + seed)) * span;
    return {
      bbox: { x: drift(FRAME_WIDTH - width, 14), y: drift(FRAME_HEIGHT - height, 19), width, height },
      classLabel: CLASSES[(seed + Math.floor(age / SCENE_S)) % CLASSES.length],
      confidence: 0.72 + 0.12 * Math.sin(age / 5 + seed),
      // Numbered up from 1 per drone, as a tracker does.
      trackId: 1 + i + 3 * Math.floor(age / SCENE_S),
    };
  });
}

/** Feed the watched drones until the returned stop runs. */
export function startDemoFleetDetections(): () => void {
  let fed = new Set<string>();
  let frameId = 0;
  const timer = setInterval(() => {
    const { watched } = useDetectionWatchStore.getState();
    const { setBatch, clearBatch } = useVisionDetectionsStore.getState();
    const now = new Set<string>();
    frameId += 1;
    for (const { slot, deviceId } of BEACON_SLOTS) {
      const nodeId = nodeIdForDevice(deviceId);
      if (!watched[deviceId] || deviceId === VISION_OFF_DEMO_DRONE || mockDetectionStream.serves(deviceId)) continue;
      now.add(nodeId);
      setBatch(nodeId, {
        modelId: "demo-yolov8n",
        cameraId: "main",
        frameId,
        tsMs: Math.round(performance.now()),
        frameWidth: FRAME_WIDTH,
        frameHeight: FRAME_HEIGHT,
        detections: scene(slot, performance.now() / 1000),
      });
    }
    for (const nodeId of fed) if (!now.has(nodeId)) clearBatch(nodeId);
    fed = now;
  }, TICK_MS);
  return () => {
    clearInterval(timer);
    for (const nodeId of fed) useVisionDetectionsStore.getState().clearBatch(nodeId);
  };
}
