import { describe, expect, it } from "vitest";
import {
  FENCE_ACTION, GEOZONE_SHAPE, GEOZONE_VERTICES_MAX, newZone, verticesUsed, zoneChanges, zoneProblem, zonesFromFc, zonesToFc, type EditedZone,
} from "@/lib/inav/geozones";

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

  it("refuse a border that crosses, touches or runs back over itself", () => {
    expect(zoneProblem(polygon(0, [[0, 0], [1, 1], [0, 1], [1, 0]]))).toBe("crossing");
    expect(zoneProblem(polygon(0, [[0, 0], [0, 2], [0, 1]]))).toBe("crossing");
    // The fourth corner lies on the first border.
    expect(zoneProblem(polygon(0, [[0, 0], [0, 2], [1, 2], [0, 1], [1, 0]]))).toBe("crossing");
    expect(zoneProblem(polygon(0, [[0, 0], [0, 2], [2, 2], [1, 1], [2, 0]]))).toBeNull();
    // A corner on a straight border is only an extra corner.
    expect(zoneProblem(polygon(0, [[0, 0], [0, 1], [0, 2], [2, 2]]))).toBeNull();
  });

  it("count the vertices of all zones together, two for a circle", () => {
    const ring = Array.from({ length: 125 }, (_, i): [number, number] => [Math.sin(i / 20), Math.cos(i / 20)]);
    expect(verticesUsed([polygon(0, ring), circle])).toBe(127);
    expect(GEOZONE_VERTICES_MAX).toBe(126);
  });
});

describe("changes to iNav geozones", () => {
  const corners = (draft: EditedZone[], saved: EditedZone[]) => zoneChanges(draft, saved).vertices.map(({ lat, lon }) => [lat, lon]);
  const clockwise = polygon(0, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const counterClockwise = [[0, 1], [1, 1], [1, 0], [0, 0]];

  it("send a clockwise border the other way round", () => {
    expect(corners([clockwise], [])).toEqual(counterClockwise);
    // One the vehicle already holds that way is put right as well.
    expect(corners([clockwise], [clockwise])).toEqual(counterClockwise);
  });

  it("know the direction of a zone across the 180th meridian", () => {
    const across: [number, number][] = [[0, 179.9], [0, -179.9], [1, -179.9], [1, 179.9]];
    expect(corners([polygon(0, across)], [])).toEqual(across);
    expect(zoneProblem(polygon(0, across))).toBeNull();
  });

  it("leave out zones that stay, and clear the slot of one that is gone", () => {
    const kept = polygon(0, [[0, 0], [0, 1], [1, 1]]);
    const { zones, vertices } = zoneChanges([kept, { ...circle, radius: 6000 }], [kept, polygon(1, [[5, 5], [5, 6], [6, 6]]), circle]);
    expect(zones.map((z) => [z.number, z.vertexCount])).toEqual([[1, 0], [3, 2]]);
    expect(vertices).toEqual([{ geozoneId: 3, vertexIdx: 0, lat: 1, lon: 2, radius: 6000 }]);
  });
});
