/**
 * @description What the configuration drawings claim, from parameters as the
 * firmwares store them.
 * @license GPL-3.0-only
 */
import { describe, expect, it } from "vitest";
import { rotorsOf, silhouetteOf } from "../airframe-geometry";
import { packMarks } from "../BatteryVisual";
import { failsafeRows, outcomeOf } from "../FailsafeVisual";
import { fenceLimits } from "../FenceVisual";
import { filterSpec } from "../FilterVisual";
import { lowPassGain, notchGain, ticks, toDb } from "../plot";
import { rateAxes } from "../RateCurveVisual";
import { returnProfile } from "../ReturnVisual";

const params = (entries: Record<string, number>) => ({
  get: (name: string) => entries[name],
  has: (name: string) => name in entries,
});

describe("battery marks", () => {
  it("reads ArduPilot pack volts and treats 0 as switched off", () => {
    const m = packMarks(params({ BATT_LOW_VOLT: 21.6, BATT_CRT_VOLT: 0, MOT_BAT_VOLT_MAX: 25.2 }));
    expect(m).toMatchObject({ low: 21.6, critical: null, full: 25.2 });
  });

  it("scales PX4 cell volts and warning shares to the pack", () => {
    const m = packMarks(params({ BAT1_N_CELLS: 4, BAT1_V_CHARGED: 4, BAT1_V_EMPTY: 3, BAT_LOW_THR: 0.25 }));
    expect(m).toMatchObject({ full: 16, empty: 12, low: 13 });
  });

  it("claims nothing without a cell count", () => {
    expect(packMarks(params({ BAT1_V_CHARGED: 4.05, BAT1_V_EMPTY: 3.6, BAT_LOW_THR: 0.15 })).low).toBeNull();
  });
});

describe("failsafe rows", () => {
  const row = (rows: ReturnType<typeof failsafeRows>, id: string) => rows.find((r) => r.id === id);

  it("marks a trigger that is switched off, by each firmware's own off value", () => {
    expect(row(failsafeRows(params({ FS_THR_ENABLE: 0 })), "radio")?.off).toBe(true);
    // Plane: 3 disables the short action, 0 is a real one; THR_FAILSAFE gates it.
    expect(row(failsafeRows(params({ FS_SHORT_ACTN: 0, THR_FAILSAFE: 1 })), "radio")?.off).toBe(false);
    expect(row(failsafeRows(params({ FS_SHORT_ACTN: 3, THR_FAILSAFE: 1 })), "radio")?.off).toBe(true);
    expect(row(failsafeRows(params({ FS_SHORT_ACTN: 0, THR_FAILSAFE: 0 })), "radio")?.off).toBe(true);
    // iNav: 0 is Land, 3 is None.
    expect(row(failsafeRows(params({ failsafe_procedure: 0 })), "radio")?.off).toBe(false);
    expect(row(failsafeRows(params({ failsafe_procedure: 3 })), "radio")?.off).toBe(true);
  });

  it("leaves out a trigger the vehicle does not have", () => {
    expect(failsafeRows(params({ FENCE_ACTION: 1, FENCE_ENABLE: 0 })).map((r) => [r.id, r.off])).toEqual([["fence", true]]);
  });

  it("reads the outcome from the option's words", () => {
    expect(outcomeOf("SmartRTL or Land")).toBe("return");
    expect(outcomeOf("Land mode")).toBe("land");
    expect(outcomeOf("Terminate")).toBe("stop");
    expect(outcomeOf("Brake or Land")).toBe("land");
    expect(outcomeOf("Warn only")).toBe("warn");
  });
});

describe("fence limits", () => {
  it("shows only the limits the type bitmask switches on", () => {
    const all = { FENCE_ALT_MAX: 120, FENCE_RADIUS: 300, FENCE_ALT_MIN: 10 };
    expect(fenceLimits(params({ ...all, FENCE_TYPE: 0b0011 }))).toEqual({ ceiling: 120, radius: 300, floor: null, polygon: false });
    expect(fenceLimits(params({ ...all, FENCE_TYPE: 0b1100 }))).toEqual({ ceiling: null, radius: null, floor: 10, polygon: true });
  });

  it("reads a PX4 distance of 0 as no limit", () => {
    expect(fenceLimits(params({ GF_MAX_HOR_DIST: 0, GF_MAX_VER_DIST: 80 }))).toMatchObject({ ceiling: 80, radius: null });
  });
});

describe("airframe", () => {
  it("puts ArduPilot quad X motor 1 front right, turning counter-clockwise", () => {
    const one = rotorsOf(params({ FRAME_CLASS: 1, FRAME_TYPE: 1 })).find((r) => r.number === 1)!;
    expect(one.x).toBeGreaterThan(0);
    expect(one.y).toBeGreaterThan(0);
    expect(one.spin).toBe("CCW");
  });

  it("reads PX4 rotor positions with X forward and Y right", () => {
    const [rotor] = rotorsOf(params({ CA_ROTOR_COUNT: 1, CA_ROTOR0_PX: 0.2, CA_ROTOR0_PY: 0, CA_ROTOR0_KM: -0.05 }));
    expect(rotor).toMatchObject({ x: 0, y: 1, spin: "CW" });
  });

  it("tells a tailsitter from other winged vehicles", () => {
    expect(silhouetteOf(params({ VT_TYPE: 0 }), "vtol")).toBe("tailsitter");
    expect(silhouetteOf(params({ VT_TYPE: 2 }), "vtol")).toBe("vtol");
    expect(silhouetteOf(params({ FRAME_CLASS: 2 }), "rover")).toBe("boat");
  });
});

describe("return profile", () => {
  it("uses the mission speed where ArduPilot stores 0", () => {
    expect(returnProfile(params({ RTL_ALT_M: 30, RTL_SPEED_MS: 0, WP_SPD: 10, RTL_LOIT_TIME: 5000 }))).toMatchObject({ height: 30, cruise: 10, wait: 5 });
  });

  it("converts iNav centimetres", () => {
    expect(returnProfile(params({ nav_rth_altitude: 5000 })).height).toBe(50);
  });
});

describe("filters", () => {
  it("passes half the power at the cutoff and cuts a notch to its depth", () => {
    expect(toDb(lowPassGain(100, 100))).toBeCloseTo(-3, 1);
    expect(toDb(notchGain(80, 80, 40, 30))).toBeCloseTo(-30, 1);
    expect(toDb(notchGain(800, 80, 40, 30))).toBeGreaterThan(-0.1);
  });

  it("draws a notch per harmonic, and none while disabled", () => {
    const notch = { INS_HNTCH_FREQ: 80, INS_HNTCH_BW: 40, INS_HNTCH_ATT: 40, INS_HNTCH_HMNCS: 3 };
    expect(filterSpec(params({ ...notch, INS_HNTCH_ENABLE: 1 })).notches.map((n) => n.centre)).toEqual([80, 160]);
    expect(filterSpec(params({ ...notch, INS_HNTCH_ENABLE: 0 })).notches).toEqual([]);
  });
});

describe("rate curves", () => {
  it("reaches the full rate at full stick on every model", () => {
    for (const p of [{ ACRO_RP_RATE: 360, ACRO_RP_EXPO: 0.3 }, { MC_ACRO_R_MAX: 360, MC_ACRO_EXPO: 0.7, MC_ACRO_SUPEXPO: 0.7 }]) {
      const roll = rateAxes(params(p as unknown as Record<string, number>))[0];
      expect(roll.rate(1)).toBeCloseTo(360);
      expect(roll.rate(-1)).toBeCloseTo(-360);
      expect(roll.rate(0.5)).toBeLessThan(180);
    }
  });
});

it("ticks land on round numbers inside the domain", () => {
  expect(ticks([0, 200])).toEqual([0, 50, 100, 150, 200]);
  expect(ticks([-40, 0])).toEqual([-40, -30, -20, -10, 0]);
});
