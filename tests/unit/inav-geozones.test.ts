import { describe, expect, it } from "vitest";
import { FENCE_ACTION, GEOZONE_SHAPE, newZone, zoneProblem, zonesFromFc, zonesToFc, type EditedZone } from "@/lib/inav/geozones";

const polygon = (number: number, corners: [number, number][]): EditedZone => ({
  ...newZone([]), number, corners: corners.map(([lat, lon]) => ({ lat, lon })),
});
const circle: EditedZone = { ...newZone([]), number: 3, shape: GEOZONE_SHAPE.CIRCULAR, corners: [{ lat: 1, lon: 2 }], radius: 5000 };

describe("iNav geozones", () => {
  it("survive the way to the vehicle's tables and back", () => {
    const zones = [polygon(0, [[1, 1], [1, 2], [2, 2]]), circle];
    const wire = zonesToFc(zones);
    // A circle takes two vertex slots on the vehicle: its center and its radius.
    expect(wire.zones.map((z) => z.vertexCount)).toEqual([3, 2]);
    expect(wire.vertices.filter((v) => v.geozoneId === 3)).toEqual([{ geozoneId: 3, vertexIdx: 0, lat: 1, lon: 2, radius: 5000 }]);
    expect(zonesFromFc(wire.zones, wire.vertices)).toEqual(zones);
  });

  it("order corners by their number, whatever order they arrive in", () => {
    const { zones, vertices } = zonesToFc([polygon(0, [[1, 1], [2, 2], [3, 3]])]);
    expect(zonesFromFc(zones, vertices.toReversed())[0].corners.map((c) => c.lat)).toEqual([1, 2, 3]);
  });

  it("give a new zone the lowest free slot", () => {
    expect(newZone([polygon(0, []), polygon(2, [])]).number).toBe(1);
    expect(newZone([]).fenceAction).toBe(FENCE_ACTION.AVOID);
  });

  it("name what is missing", () => {
    expect(zoneProblem(polygon(0, [[1, 1], [2, 2]]))).toBe("corners");
    expect(zoneProblem({ ...circle, radius: 0 })).toBe("circle");
    expect(zoneProblem({ ...circle, minAlt: 5000, maxAlt: 4000 })).toBe("height");
    // A ceiling of 0 is no ceiling.
    expect(zoneProblem({ ...circle, minAlt: 5000, maxAlt: 0 })).toBeNull();
  });
});
