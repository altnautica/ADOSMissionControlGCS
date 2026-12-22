/**
 * A page asks for the current parameter name in its current unit; an aircraft
 * on an older release answers to the previous name, often in centi-units.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { PARAM_RENAMES, resolveParamName, withPreviousNames } from "@/lib/fc/param-renames";

describe("resolveParamName", () => {
  it.each([
    ["RTL_ALT_M", "RTL_ALT", 100],
    ["WP_SPD", "WPNAV_SPEED", 100],
    ["Q_WP_SPD", "Q_WP_SPEED", 100],
    ["ROLL_LIMIT_DEG", "LIM_ROLL_CD", 100],
    ["AIRSPEED_MIN", "ARSPD_FBW_MIN", 1],
    ["PSC_D_VEL_P", "PSC_VELZ_P", 1],
    ["PSC_D_ACC_P", "PSC_ACCZ_P", 10],
    ["Q_P_D_ACC_IMAX", "Q_P_ACCZ_IMAX", 1000],
  ])("%s binds to %s", (current, previous, perCurrent) => {
    expect(resolveParamName(current, new Set([previous]))).toEqual({ name: previous, perCurrent });
    expect(resolveParamName(current, new Set([current, previous]))).toEqual({ name: current, perCurrent: 1 });
    expect(withPreviousNames([current])).toEqual([current, previous]);
  });

  it("binds to the newest spelling the vehicle has when a name changed twice", () => {
    expect(resolveParamName("PSC_JERK_NE", new Set(["PSC_NE_JERK"])).name).toBe("PSC_NE_JERK");
    expect(resolveParamName("PSC_JERK_NE", new Set(["PSC_JERK_XY"])).name).toBe("PSC_JERK_XY");
    expect(withPreviousNames(["PSC_JERK_NE"])).toEqual(["PSC_JERK_NE", "PSC_NE_JERK", "PSC_JERK_XY"]);
  });

  it("gives every previous name one meaning", () => {
    expect(new Set(PARAM_RENAMES.map((r) => r.previous)).size).toBe(PARAM_RENAMES.length);
  });
});
