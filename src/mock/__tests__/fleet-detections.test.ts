/**
 * @module mock/fleet-detections.test
 * @description The demo feeds boxes for every drone a view watches, never for
 * the drone whose detector is off, and drops them once nobody watches.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startDemoFleetDetections } from "@/mock/fleet-detections";
import { VISION_OFF_DEMO_DRONE } from "@/mock/mock-detections";
import { watchDetections } from "@/stores/detection-watch-store";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  stop = startDemoFleetDetections();
});
afterEach(() => {
  stop();
  useVisionDetectionsStore.getState().clear();
  vi.useRealTimers();
});

const fed = () => Object.keys(useVisionDetectionsStore.getState().batches).sort();

describe("demo boxes of the whole fleet", () => {
  it("follow who is watched", () => {
    vi.advanceTimersByTime(1000);
    expect(fed()).toEqual([]);

    const release = watchDetections(["alpha-1", "mike-13", VISION_OFF_DEMO_DRONE]);
    vi.advanceTimersByTime(1000);
    expect(fed()).toEqual(["node:alpha-1", "node:mike-13"]);
    const batch = useVisionDetectionsStore.getState().batches["node:alpha-1"];
    for (const { bbox } of batch.detections) {
      expect(bbox!.x).toBeGreaterThanOrEqual(0);
      expect(bbox!.x + bbox!.width).toBeLessThanOrEqual(batch.frameWidth);
      expect(bbox!.y + bbox!.height).toBeLessThanOrEqual(batch.frameHeight);
    }

    release();
    vi.advanceTimersByTime(200);
    expect(fed()).toEqual([]);
  });
});
