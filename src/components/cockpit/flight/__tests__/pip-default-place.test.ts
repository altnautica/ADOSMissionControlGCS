/**
 * @license GPL-3.0-only
 *
 * The PiP inset opens clear of the altitude tape and the wind readout when
 * the flight instruments are up, and in the centre's top right corner when
 * they are not.
 */

import { describe, expect, it } from "vitest";

import { flightGrid, pipDefaultPosition, rectInside, rectsIntersect, type Rect } from "../flight-grid";

const PIP = { w: 208, h: 167 };

describe("PiP default place", () => {
  it.each([
    [1000, 700],
    [1280, 720],
    [1280, 1100],
    [1500, 1000],
  ])("clears the right tapes and the wind readout at %ix%i", (width, height) => {
    const grid = flightGrid({ width, height, widthClass: "expanded" });
    const c = grid.zones.center!;
    const { left, top } = pipDefaultPosition(grid, true);
    const pip: Rect = { x: left, y: top, ...PIP };
    // `.tape.r` with its caption and reference button, `.hud-vsi` beside it.
    const tapes: Rect = { x: c.x + c.w - 148, y: c.y + c.h / 2 - 160, w: 118, h: 320 };
    // `.hud-wind`, right of the heading tape.
    const wind: Rect = { x: c.x + c.w / 2 + Math.min(240, c.w * 0.3) + 12, y: c.y + 50, w: 96, h: 28 };
    expect(rectInside(pip, c)).toBe(true);
    expect(rectsIntersect(pip, tapes)).toBe(false);
    expect(rectsIntersect(pip, wind)).toBe(false);
  });

  it("opens in the corner with no instruments up", () => {
    const grid = flightGrid({ width: 1280, height: 720, widthClass: "expanded" });
    const c = grid.zones.center!;
    expect(pipDefaultPosition(grid, false)).toEqual({ left: c.x + c.w - PIP.w - 8, top: c.y + 8 });
  });
});
