/**
 * @license GPL-3.0-only
 *
 * Two names on one side of the reach map never print over each other, and
 * none leaves the drawing.
 */

import { describe, expect, it } from "vitest";

import { spreadLabels, type MeshLabel } from "../mesh-labels";

const BOX = { gap: 14, min: 6, max: 244 };
const right = (...ys: number[]): MeshLabel[] => ys.map((y, i) => ({ id: `r${i}`, side: "right", y }));

/** The smallest distance between two of the heights. */
function closest(ys: Iterable<number>): number {
  const sorted = [...ys].sort((a, b) => a - b);
  return Math.min(...sorted.slice(1).map((y, i) => y - sorted[i]));
}

describe("spreadLabels", () => {
  it("leaves names that are already apart on their nodes", () => {
    expect([...spreadLabels(right(40, 80, 200), BOX).values()]).toEqual([40, 80, 200]);
  });

  it("separates names at nearly the same height and keeps their order", () => {
    const out = spreadLabels(right(100, 104, 102), BOX);
    expect(closest(out.values())).toBeGreaterThanOrEqual(12);
    expect(out.get("r0")!).toBeLessThan(out.get("r2")!);
    expect(out.get("r2")!).toBeLessThan(out.get("r1")!);
  });

  it("pushes a pile at the bottom edge up instead of out of the drawing", () => {
    const out = spreadLabels(right(238, 242, 243), BOX);
    expect(closest(out.values())).toBeGreaterThanOrEqual(12);
    expect(Math.max(...out.values())).toBeLessThanOrEqual(BOX.max);
  });

  it("lets a left and a right name share a height", () => {
    const out = spreadLabels([{ id: "l", side: "left", y: 100 }, { id: "r", side: "right", y: 100 }], BOX);
    expect([...out.values()]).toEqual([100, 100]);
  });

  it("shares the height evenly when there are more names than fit", () => {
    const out = spreadLabels(right(...Array.from({ length: 41 }, () => 120)), BOX);
    expect(Math.min(...out.values())).toBeCloseTo(BOX.min);
    expect(Math.max(...out.values())).toBeCloseTo(BOX.max);
    expect(closest(out.values())).toBeCloseTo((BOX.max - BOX.min) / 40);
  });
});
