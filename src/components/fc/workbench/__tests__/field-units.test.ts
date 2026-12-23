/**
 * @description The unit a value is shown in when its page does not say: large
 * units for the small ones firmware stores, units that stand only in a name or
 * a description, and none where the documented one is wrong.
 * @license GPL-3.0-only
 */
import { describe, expect, it } from "vitest";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { shownUnit, withoutUnit } from "../field-units";

const meta = (fields: Partial<ParamMetadata>): ParamMetadata => ({ name: "X", humanName: "", description: "", ...fields });

describe("shownUnit", () => {
  it.each([
    ["cm", "m", 0.01], ["cm/s", "m/s", 0.01], ["cdeg", "°", 0.01], ["d%", "%", 0.1], ["norm", "%", 100],
  ])("shows a value stored in %s in %s", (units, unit, scale) => {
    expect(shownUnit("SOME_PARAM", meta({ units }))).toEqual({ unit, scale });
  });

  it("reads a unit that stands only in the name, and takes it out of the label", () => {
    const humanName = "Vertical speed (metres/sec)";
    expect(shownUnit("SOME_PARAM", meta({ humanName }))).toEqual({ unit: "m/s", scale: 1 });
    expect(withoutUnit(humanName, undefined)).toBe("Vertical speed");
    expect(withoutUnit("Gain (roll)", undefined)).toBe("Gain (roll)");
  });

  it("knows the units an iNav setting only describes", () => {
    expect(shownUnit("limit_cont_current", meta({}))).toEqual({ unit: "A", scale: 0.1 });
    expect(shownUnit("nav_fw_launch_velocity", meta({}))).toEqual({ unit: "m/s", scale: 0.01 });
  });

  it("leaves a level that may be below zero as it is", () => {
    expect(shownUnit("COM_ARM_BAT_MIN", meta({ units: "norm" }))).toEqual({ unit: undefined, scale: 1 });
  });
});
