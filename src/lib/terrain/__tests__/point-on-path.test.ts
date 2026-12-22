/**
 * @license GPL-3.0-only
 *
 * A camera trigger is drawn on the resolved path: its place along a leg is
 * found between that leg's sub-samples, whatever their number.
 */

import { describe, expect, it } from "vitest";
import { Cartesian3 } from "@cesium/core";
import { pointOnPath } from "@/lib/terrain-utils";

// Leg 0 has three sub-samples and climbs a hill; leg 1 has none.
const path = {
  positions: [0, 10, 50, 10, 0].map((z, i) => new Cartesian3(i * 100, 0, z)).concat(new Cartesian3(1000, 0, 0)),
  waypointIndices: [0, 4, 5],
};

describe("pointOnPath", () => {
  it("follows the sub-samples of a leg", () => {
    expect(pointOnPath(path, 0.5)).toMatchObject({ x: 200, z: 50 });
    expect(pointOnPath(path, 0.375)).toMatchObject({ x: 150, z: 30 });
    expect(pointOnPath(path, 1.5)).toMatchObject({ x: 700, z: 0 });
  });

  it("returns the waypoint itself at a whole index, the last one included", () => {
    expect(pointOnPath(path, 1)).toMatchObject({ x: 400, z: 0 });
    expect(pointOnPath(path, 2)).toMatchObject({ x: 1000, z: 0 });
  });
});
