/**
 * @license GPL-3.0-only
 *
 * A pair of settings that crossed is a problem of both, and a limit that is
 * switched off is no part of a pair.
 */

import { describe, expect, it } from "vitest";
import messages from "../../../../../locales/en.json";
import type { FcPageSpec, FcProblem, FcValues } from "@/components/fc/workbench/page-spec";
import { motorsPage } from "../ap-motors";
import { failsafePage } from "../failsafe";
import { geofencePage } from "../geofence";
import { ordered } from "../ordered";
import { outputsPage } from "../outputs";
import { powerPage } from "../power";
import { px4FlightBehaviorPage } from "../px4-flight-behavior";
import { px4FwTuningPage } from "../px4-fw-tuning";
import { px4SafetyPage } from "../px4-safety";
import { tecsPage } from "../tecs";

const params = (entries: Record<string, number>): FcValues => new Map(Object.entries(entries));
const problems = (page: FcPageSpec, entries: Record<string, number>): readonly FcProblem[] =>
  [page.problem!(params(entries), null) ?? []].flat() as FcProblem[];

describe("ordered", () => {
  it("names both parameters of each crossed pair, and only those", () => {
    const check = ordered([{ below: "A", above: "B" }, { below: "B", above: "C", says: "own" }]);
    expect(check(params({ A: 1, B: 2, C: 3 }))).toEqual([]);
    expect(check(params({ A: 1, B: 5, C: 3 }))).toEqual([{ key: "own", params: ["B", "C"] }]);
    expect(check(params({ A: 9, B: 5, C: 3 })).map((p) => p.params)).toEqual([["A", "B"], ["B", "C"]]);
  });

  it("lets equal values pass unless the pair is strict", () => {
    const rule = { below: "A", above: "B" };
    expect(ordered([rule])(params({ A: 2, B: 2 }))).toEqual([]);
    expect(ordered([{ ...rule, strict: true }])(params({ A: 2, B: 2 }))).toHaveLength(1);
  });

  it("does not judge a value that is off or was not reported", () => {
    const check = ordered([{ below: "A", above: "B", offAt: 0 }]);
    expect(check(params({ A: 5, B: 0 }))).toEqual([]);
    expect(check(params({ A: 5 }))).toEqual([]);
    // Zero is a value like any other where nothing says it is off.
    expect(ordered([{ below: "A", above: "B" }])(params({ A: 5, B: 0 }))).toHaveLength(1);
  });
});

describe("pages with pairs", () => {
  const crossed: [string, FcPageSpec, Record<string, number>, string[][]][] = [
    ["low battery under critical", powerPage, { BATT_LOW_VOLT: 9, BATT_CRT_VOLT: 9.6 }, [["BATT_CRT_VOLT", "BATT_LOW_VOLT"]]],
    ["the same on the failsafe page, in mAh", failsafePage, { BATT_LOW_MAH: 300, BATT_CRT_MAH: 300 }, [["BATT_CRT_MAH", "BATT_LOW_MAH"]]],
    ["PX4 critical under emergency", powerPage, { BAT_LOW_THR: 0.15, BAT_CRIT_THR: 0.04, BAT_EMERGEN_THR: 0.05 }, [["BAT_EMERGEN_THR", "BAT_CRIT_THR"]]],
    ["fence floor over the ceiling", geofencePage, { FENCE_TYPE: 0b1001, FENCE_ALT_MIN: 120, FENCE_ALT_MAX: 100 }, [["FENCE_ALT_MIN", "FENCE_ALT_MAX"]]],
    ["plane airspeeds", tecsPage, { AIRSPEED_MIN: 30, AIRSPEED_MAX: 20 }, [["AIRSPEED_MIN", "AIRSPEED_MAX"]]],
    ["PX4 airspeeds", px4FwTuningPage, { FW_AIRSPD_MIN: 30, FW_AIRSPD_MAX: 20 }, [["FW_AIRSPD_MIN", "FW_AIRSPD_MAX"]]],
    ["PX4 cruise speed over the speed limit", px4FlightBehaviorPage, { MPC_XY_CRUISE: 14, MPC_VEL_MANUAL: 12, MPC_XY_VEL_MAX: 12 }, [["MPC_XY_CRUISE", "MPC_XY_VEL_MAX"]]],
    ["PX4 hover throttle over the highest", px4FlightBehaviorPage, { MPC_THR_MIN: 0.1, MPC_THR_HOVER: 0.9, MPC_THR_MAX: 0.8 }, [["MPC_THR_HOVER", "MPC_THR_MAX"]]],
    ["PX4 landing descent over a limit on another page", px4SafetyPage, { MPC_Z_V_AUTO_DN: 2, MPC_Z_VEL_MAX_DN: 1.5 }, [["MPC_Z_V_AUTO_DN", "MPC_Z_VEL_MAX_DN"]]],
    ["motor spin", motorsPage, { MOT_SPIN_ARM: 0.2, MOT_SPIN_MIN: 0.15, MOT_SPIN_MAX: 0.95 }, [["MOT_SPIN_ARM", "MOT_SPIN_MIN"]]],
    ["two outputs", outputsPage, { SERVO2_MIN: 1900, SERVO2_TRIM: 1500, SERVO2_MAX: 1100, SERVO9_MIN: 1000, SERVO9_TRIM: 900, SERVO9_MAX: 2000 },
      [["SERVO2_MIN", "SERVO2_TRIM", "SERVO2_MAX"], ["SERVO9_MIN", "SERVO9_TRIM", "SERVO9_MAX"]]],
  ];
  it.each(crossed)("%s", (_, page, values, expected) => {
    const found = problems(page, values);
    expect(found.map((p) => p.params)).toEqual(expected);
    for (const { key } of found) expect(messages.fcPages).toHaveProperty(key);
  });

  it("leaves limits alone that are switched off", () => {
    expect(problems(powerPage, { BATT_LOW_VOLT: 0, BATT_CRT_VOLT: 9.6 })).toEqual([]);
    expect(problems(geofencePage, { FENCE_TYPE: 0b0001, FENCE_ALT_MIN: 120, FENCE_ALT_MAX: 100 })).toEqual([]);
    expect(problems(motorsPage, { MOT_SPIN_ARM: 0.15, MOT_SPIN_MIN: 0.15, MOT_SPIN_MAX: 0.95 })).toEqual([]);
  });
});
