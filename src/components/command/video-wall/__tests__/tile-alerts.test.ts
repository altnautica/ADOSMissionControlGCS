/**
 * Which detections outline a tile.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import type { VisionDetection } from "@/stores/vision-detections-store";
import { createDetectionWatch } from "../tile-alerts";

const seen = (...labels: string[]) => ({
  detections: labels.map((classLabel): VisionDetection => ({ classLabel, confidence: 0.9 })),
});

describe("createDetectionWatch", () => {
  it("does not alert for what is already in view when the wall opens", () => {
    const isNew = createDetectionWatch();
    expect(isNew(seen("person"), 0)).toBe(false);
    expect(isNew(seen("person"), 100)).toBe(false);
  });

  it("alerts once for a new kind of object, not on every frame", () => {
    const isNew = createDetectionWatch();
    isNew(seen(), 0);
    expect(isNew(seen("person"), 100)).toBe(true);
    expect(isNew(seen("person", "person"), 200)).toBe(false);
    expect(isNew(seen("person", "car"), 300)).toBe(true);
  });

  it("does not alert for a flicker but does for a return", () => {
    const isNew = createDetectionWatch();
    isNew(seen("person"), 0);
    isNew(seen(), 100);
    expect(isNew(seen("person"), 9_000)).toBe(false);
    expect(isNew(seen("person"), 20_000)).toBe(true);
  });

  it("ignores boxes held over from an earlier frame", () => {
    const isNew = createDetectionWatch();
    isNew(seen(), 0);
    expect(isNew({ detections: [{ classLabel: "car", confidence: 0.9, held: true }] }, 100)).toBe(false);
  });
});
