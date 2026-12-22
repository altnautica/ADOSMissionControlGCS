/**
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { BLANK_LED, stripLength } from "../led-strip";

describe("strip length", () => {
  it("ends at the first empty slot, as the firmware counts", () => {
    const led = { ...BLANK_LED, x: 1, color: 1 };
    expect(stripLength([led, led, BLANK_LED, led])).toBe(2);
    expect(stripLength([led])).toBe(1);
  });
});
