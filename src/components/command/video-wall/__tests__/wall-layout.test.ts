/**
 * Order, layout choice, paging and places of the video wall.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { orderWall, pageAfterChange, pageCount, placeTiles, resolveLayout, type TilePlace } from "../wall-layout";

const node = (deviceId: string, slot: number | null, name = deviceId) => ({ deviceId, slot, name });

const overlaps = (a: TilePlace, b: TilePlace) =>
  a.left < b.left + b.width - 1e-6 &&
  b.left < a.left + a.width - 1e-6 &&
  a.top < b.top + b.height - 1e-6 &&
  b.top < a.top + a.height - 1e-6;

describe("orderWall", () => {
  it("puts pinned tiles first in pin order, then slots, then names", () => {
    const nodes = [node("x", null, "Unit 10"), node("y", null, "Unit 9"), node("b", 2), node("a", 1), node("c", 3)];
    expect(orderWall(nodes, ["c", "y"])).toEqual(["c", "y", "a", "b", "x"]);
  });

  it("gives the same order whatever order the nodes arrive in", () => {
    const nodes = [node("a", 1), node("b", 1, "same"), node("c", 1, "same"), node("d", null, "same"), node("e", null)];
    const first = orderWall(nodes, []);
    expect(orderWall([...nodes].reverse(), [])).toEqual(first);
    expect(orderWall([nodes[2], nodes[4], nodes[0], nodes[3], nodes[1]], [])).toEqual(first);
  });
});

describe("layout and pages", () => {
  it("auto keeps one large picture up to eight tiles and pages nines above", () => {
    expect(resolveLayout("auto", 8)).toBe("1+7");
    expect(resolveLayout("auto", 9)).toBe("3x3");
    expect(resolveLayout("auto", 24)).toBe("3x3");
    expect(resolveLayout("6x4", 3)).toBe("6x4");
  });

  it.each([
    ["1+7", 24, 3],
    ["3x3", 24, 3],
    ["4x4", 24, 2],
    ["6x4", 24, 1],
    ["6x4", 25, 2],
    ["3x3", 0, 1],
  ] as const)("%s shows %i tiles on %i pages", (layout, tiles, pages) => {
    expect(pageCount(layout, tiles)).toBe(pages);
  });

  it("stays with the tile that leads the page when the layout changes", () => {
    expect(pageAfterChange("3x3", "4x4", 2, 24)).toBe(1);
    expect(pageAfterChange("3x3", "6x4", 2, 24)).toBe(0);
    expect(pageAfterChange("4x4", "3x3", 1, 24)).toBe(1);
  });
});

describe("placeTiles", () => {
  it.each([
    ["1+7", 1],
    ["1+7", 3],
    ["1+7", 8],
    ["1+7", 11],
    ["3x3", 24],
    ["4x4", 24],
    ["6x4", 24],
  ] as const)("%s places %i tiles inside the wall without overlap", (layout, count) => {
    const places = placeTiles(layout, count, null);
    expect(places).toHaveLength(count);
    for (const p of places) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left + p.width).toBeLessThanOrEqual(100 + 1e-6);
      expect(p.top + p.height).toBeLessThanOrEqual(100 + 1e-6);
    }
    places.forEach((a, i) => places.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
  });

  it("gives a lone tile the whole page and the first of eight the largest place", () => {
    expect(placeTiles("1+7", 1, null)[0]).toEqual({ left: 0, top: 0, width: 100, height: 100 });
    const places = placeTiles("1+7", 8, null);
    expect(places[0].width).toBe(75);
    expect(places.slice(1).every((p) => p.width === 25)).toBe(true);
  });

  it("enlarges a tile over its own place and moves no other tile", () => {
    for (let i = 0; i < 24; i++) {
      const before = placeTiles("6x4", 24, null);
      const after = placeTiles("6x4", 24, i);
      expect(after[i].width).toBeGreaterThan(before[i].width * 2);
      expect(overlaps(after[i], before[i])).toBe(true);
      expect(after[i].left + after[i].width).toBeLessThanOrEqual(100 + 1e-6);
      expect(after[i].top + after[i].height).toBeLessThanOrEqual(100 + 1e-6);
      expect(after.filter((_, j) => j !== i)).toEqual(before.filter((_, j) => j !== i));
    }
  });

  it("keeps an enlarged tile on its own page", () => {
    const place = placeTiles("3x3", 24, 9)[9];
    expect(place.top).toBeCloseTo(100 / 3);
    expect(place.top + place.height).toBeLessThanOrEqual(200 / 3 + 1e-6);
  });

  it("trades places with the large tile in the 1+7 layout", () => {
    const before = placeTiles("1+7", 8, null);
    const after = placeTiles("1+7", 8, 5);
    expect(after[5]).toEqual(before[0]);
    expect(after[0]).toEqual(before[5]);
    expect(placeTiles("1+7", 8, 0)).toEqual(before);
  });
});
