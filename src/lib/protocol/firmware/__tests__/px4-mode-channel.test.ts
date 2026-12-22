/**
 * PX4's mode-slot bands follow the channel calibration, not ArduPilot's fixed
 * bands: at 1165 us ArduPilot selects slot 1 and PX4 slot 2.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { PX4_DEFAULT_CALIBRATION, px4ModeBands, px4ModeSlot } from "../px4-mode-channel";

describe("PX4 mode slots", () => {
  it("puts 1165 us in slot 2", () => {
    expect(px4ModeSlot(1165, PX4_DEFAULT_CALIBRATION) + 1).toBe(2);
  });

  it("covers the calibrated range with six touching bands", () => {
    const bands = px4ModeBands(PX4_DEFAULT_CALIBRATION);
    expect(bands).toHaveLength(6);
    expect(bands[0].min).toBe(1000);
    expect(bands[5].max).toBe(2000);
    for (let i = 1; i < bands.length; i++) expect(bands[i].min).toBe(bands[i - 1].max + 1);
  });

  it("mirrors the slots of a reversed channel", () => {
    expect(px4ModeSlot(1000, { ...PX4_DEFAULT_CALIBRATION, reversed: true })).toBe(5);
  });
});
