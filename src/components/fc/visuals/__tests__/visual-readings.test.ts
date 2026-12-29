/**
 * @description What the configuration drawings claim, from parameters as the
 * firmwares store them.
 * @license GPL-3.0-only
 */
import { describe, expect, it } from "vitest";
import { motorsUnplaced, rotorsOf, silhouetteOf, thrustersOf } from "../airframe-geometry";
import { packMarks } from "../BatteryVisual";
import { failsafeRows, outcomeOf } from "../FailsafeVisual";
import { fenceLimits } from "../FenceVisual";
import { filterSpec } from "../FilterVisual";
import { lowPassGain, notchGain, ticks, toDb } from "../plot";
import { sinkRate } from "../GlidePolarVisual";
import { rateAxes } from "../RateCurveVisual";
import { returnProfile } from "../ReturnVisual";
import { rampSpeed, rampTime, speedRamp } from "../SpeedRampVisual";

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
  /** The row of one trigger: whether it is off, and the parameter that decides. */
  const row = (id: string, values: Record<string, number>, vehicleClass = "copter") => {
    const found = failsafeRows(params(values), vehicleClass).find((r) => r.id === id);
    return found && [found.off, found.param];
  };

  it("marks a trigger that is switched off, by each firmware's own off value", () => {
    expect(row("radio", { FS_THR_ENABLE: 0 })).toEqual([true, "FS_THR_ENABLE"]);
    // Plane: 3 disables the short action, 0 is a real one; THR_FAILSAFE gates it, and its 2 takes no action.
    expect(row("radio", { FS_SHORT_ACTN: 0, THR_FAILSAFE: 1 }, "plane")).toEqual([false, "FS_SHORT_ACTN"]);
    expect(row("radio", { FS_SHORT_ACTN: 3, THR_FAILSAFE: 1 }, "plane")![0]).toBe(true);
    expect(row("radio", { FS_SHORT_ACTN: 0, THR_FAILSAFE: 0 }, "plane")![0]).toBe(true);
    expect(row("radio", { FS_SHORT_ACTN: 0, THR_FAILSAFE: 2 }, "plane")![0]).toBe(true);
    // iNav: 0 is Land, 3 is None.
    expect(row("radio", { failsafe_procedure: 0 })![0]).toBe(false);
    expect(row("radio", { failsafe_procedure: 3 })![0]).toBe(true);
  });

  it("shows the action a rover takes, for the radio and the ground station", () => {
    const rover = { FS_THR_ENABLE: 1, FS_GCS_ENABLE: 1 };
    for (const id of ["radio", "groundStation"]) {
      expect(row(id, { ...rover, FS_ACTION: 2 }, "rover")).toEqual([false, "FS_ACTION"]);
      expect(row(id, { ...rover, FS_ACTION: 0 }, "rover")).toEqual([true, "FS_ACTION"]);
      expect(row(id, { FS_THR_ENABLE: 0, FS_GCS_ENABLE: 0, FS_ACTION: 2 }, "rover")![0]).toBe(true);
    }
  });

  it("has no battery failsafe without a level to trigger on, and shows one that only warns", () => {
    expect(row("batteryLow", { BATT_FS_LOW_ACT: 2, BATT_LOW_VOLT: 0, BATT_LOW_MAH: 0 })![0]).toBe(true);
    expect(row("batteryLow", { BATT_FS_LOW_ACT: 2, BATT_LOW_VOLT: 0, BATT_LOW_MAH: 500 })![0]).toBe(false);
    expect(row("batteryCritical", { BATT_FS_CRT_ACT: 1, BATT_CRT_VOLT: 0, BATT_CRT_MAH: 0 })![0]).toBe(true);
    expect(row("batteryLow", { BATT_FS_LOW_ACT: 0, BATT_LOW_VOLT: 14, BATT_LOW_MAH: 0 })![0]).toBe(false);
  });

  it("does not call a report off, where 0 is one", () => {
    expect(row("position", { FS_EKF_ACTION: 0 }, "copter")![0]).toBe(false);
    expect(row("position", { FS_EKF_ACTION: 0 }, "rover")![0]).toBe(true);
    expect(row("fence", { FENCE_ACTION: 0, FENCE_ENABLE: 1 })![0]).toBe(false);
    expect(row("fence", { GF_ACTION: 0 })![0]).toBe(true);
  });

  it("leaves out a trigger the vehicle does not have", () => {
    expect(failsafeRows(params({ FENCE_ACTION: 1, FENCE_ENABLE: 0 }), "copter").map((r) => [r.id, r.off])).toEqual([["fence", true]]);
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

  it("tells a PX4 pusher from a lift rotor by its thrust axis", () => {
    const at = (n: number, px: number, axis: Record<string, number>) => ({ [`CA_ROTOR${n}_PX`]: px, [`CA_ROTOR${n}_PY`]: 0, ...axis });
    const rotors = rotorsOf(params({
      CA_ROTOR_COUNT: 4,
      ...at(0, 0.2, { CA_ROTOR0_AX: 0, CA_ROTOR0_AZ: -1 }),
      ...at(1, -0.2, { CA_ROTOR1_AX: 1, CA_ROTOR1_AZ: 0 }),
      ...at(2, 0.1, { CA_ROTOR2_AX: 0.2, CA_ROTOR2_AZ: -0.98 }),
      ...at(3, 0.1, {}),
    }));
    expect(rotors.map((r) => [r.number, r.pusher])).toEqual([[1, false], [2, true], [3, false], [4, false]]);
  });

  it("puts a submarine's thrusters on the side ArduSub's motor matrix gives them", () => {
    const side = (frame: number, n: number) => {
      const found = thrustersOf(params({ FRAME_CONFIG: frame })).find((r) => r.number === n)!;
      return [Math.sign(found.x), Math.sign(found.y), found.thruster];
    };
    expect(side(1, 1)).toEqual([1, 1, "along"]);
    expect(side(1, 4)).toEqual([-1, -1, "along"]);
    expect(side(2, 6)).toEqual([-1, 1, "vertical"]);
    expect(side(0, 5)).toEqual([0, -1, "vertical"]);
    expect(side(5, 3)).toEqual([1, 0, "vertical"]);
    // Frames the matrix does not place are not drawn at a guess.
    expect(thrustersOf(params({ FRAME_CONFIG: 3 }))).toEqual([]);
    expect(thrustersOf(params({ FRAME_CONFIG: 7 }))).toEqual([]);
  });

  it("says that motors have no known place, and only for a vehicle that has motors", () => {
    expect(motorsUnplaced(params({ FRAME_CLASS: 1, FRAME_TYPE: 1 }), "copter")).toBe(false);
    expect(motorsUnplaced(params({ FRAME_CLASS: 99 }), "copter")).toBe(true);
    expect(motorsUnplaced(params({ FRAME_CLASS: 6 }), "copter")).toBe(false);
    expect(motorsUnplaced(params({ FRAME_CLASS: 0 }), "copter")).toBe(false);
    expect(motorsUnplaced(params({ FRAME_CLASS: 1 }), "rover")).toBe(false);
    expect(motorsUnplaced(params({ FRAME_CONFIG: 1 }), "sub")).toBe(false);
    expect(motorsUnplaced(params({ FRAME_CONFIG: 3 }), "sub")).toBe(true);
    expect(motorsUnplaced(params({ BF_MIXER: 1 }), "copter")).toBe(true);
    expect(motorsUnplaced(params({}), "plane")).toBe(false);
    expect(motorsUnplaced(params({}), "plane", 2)).toBe(true);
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

  it("draws a quadplane by the way it comes back", () => {
    const quadplane = { RTL_ALTITUDE: 100, LAND_FLARE_ALT: 3, Q_RTL_ALT: 15, Q_LAND_FINAL_ALT: 6, Q_WP_SPD: 5 };
    for (const mode of [0, 1, 2]) {
      expect(returnProfile(params({ ...quadplane, Q_RTL_MODE: mode }))).toMatchObject({ height: 100, slowBelow: 3, hover: false });
    }
    expect(returnProfile(params({ ...quadplane, Q_RTL_MODE: 3 }))).toMatchObject({ height: 15, slowBelow: 6, cruise: 5, hover: true });
  });

  it("brings a PX4 VTOL back on its wing and down on its lift motors", () => {
    const px4 = { RTL_RETURN_ALT: 30, MPC_XY_CRUISE: 5, FW_AIRSPD_TRIM: 15, MPC_LAND_ALT2: 5, MPC_LAND_SPEED: 0.7 };
    expect(returnProfile(params({ ...px4, VT_TYPE: 2 }), "vtol")).toMatchObject({ hover: true, cruise: 15, slowBelow: 5, touchdown: 0.7 });
    expect(returnProfile(params(px4), "copter")).toMatchObject({ hover: false, cruise: 5 });
  });

  it("reads an iNav plane's flare height, which a multirotor stores but does not use", () => {
    const inav = { nav_rth_altitude: 5000, nav_fw_land_flare_alt: 150, nav_land_slowdown_minalt: 500 };
    expect(returnProfile(params(inav), "plane").slowBelow).toBe(1.5);
    expect(returnProfile(params(inav), "copter").slowBelow).toBe(5);
    expect(returnProfile(params({ ...inav, nav_fw_land_flare_alt: undefined as unknown as number }), "plane").slowBelow).toBe(5);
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

describe("speed ramp", () => {
  it("reads a limit of 0 or -1 as none, and braking like starting when it has no limit of its own", () => {
    expect(speedRamp(params({ CRUISE_SPEED: 2, ATC_ACCEL_MAX: 1, ATC_DECEL_MAX: 0, WP_JERK: 0 }))).toEqual({ cruise: 2, accel: 1, decel: 1, jerk: null });
    expect(speedRamp(params({ RO_SPEED_LIM: -1 }))).toBeNull();
  });

  it("reaches the speed in the time it states, whether or not full acceleration is reached", () => {
    for (const [v, a, j] of [[5, 3, 4], [1, 5, 4], [10, 2, null]] as const) {
      const whole = rampTime(v, a, j);
      expect(rampSpeed(whole * 0.999, v, a, j)).toBeCloseTo(v, 1);
      // The ramp is symmetric, so half the time gives half the speed.
      expect(rampSpeed(whole / 2, v, a, j)).toBeCloseTo(v / 2, 5);
    }
  });
});

describe("glide polar", () => {
  const polar = { cd0: 0.027, b: 0.031, k: 25.6 };
  it("sinks faster in a turn, and at both ends of the speed range", () => {
    expect(sinkRate(polar, 9, 30)).toBeGreaterThan(sinkRate(polar, 9));
    const best = sinkRate(polar, 5);
    expect(sinkRate(polar, 2)).toBeGreaterThan(best);
    expect(sinkRate(polar, 20)).toBeGreaterThan(best);
  });
});

describe("acro rates", () => {
  it("draws a sub's gain as the rate at full stick, and a plane's yaw", () => {
    expect(rateAxes(params({ ACRO_RP_P: 4, ACRO_YAW_P: 2, ACRO_EXPO: 0 })).map((a) => a.rate(1))).toEqual([180, 180, 90]);
    expect(rateAxes(params({ ACRO_ROLL_RATE: 180, ACRO_PITCH_RATE: 90, ACRO_YAW_RATE: 45 })).map((a) => a.axis)).toEqual(["roll", "pitch", "yaw"]);
  });
});

describe("Betaflight and iNav readings", () => {
  it("place a Betaflight quad's motors, turned over when the yaw is reversed", () => {
    expect(rotorsOf(params({ BF_MIXER: 3 }))[0]).toMatchObject({ number: 1, x: 0.7, y: -0.7, spin: "CW" });
    expect(rotorsOf(params({ BF_MIXER: 3, BF_MIXER_YAW_REVERSED: 1 }))[0].spin).toBe("CCW");
    expect(rotorsOf(params({ BF_MIXER: 1 }))).toEqual([]);
  });

  it("widen a Betaflight notch from its cutoff, and skip one that is off", () => {
    expect(filterSpec(params({ BF_GYRO_NOTCH_HZ: 200, BF_GYRO_NOTCH_CUTOFF: 100, BF_GYRO_NOTCH2_HZ: 0 })).notches)
      .toEqual([{ centre: 200, bandwidth: 300, depthDb: 40 }]);
  });

  it("use the dynamic low-pass in place of the fixed one", () => {
    expect(filterSpec(params({ BF_GYRO_LPF_HZ: 250, BF_GYRO_LPF_DYN_MIN_HZ: 180, BF_GYRO_LPF2_HZ: 500 })).lowPass).toEqual([180, 500]);
    expect(filterSpec(params({ gyro_filter_mode: 2, gyro_main_lpf_hz: 60, gyro_dyn_lpf_min_hz: 90 })).lowPass).toEqual([90]);
  });

  it("read iNav rates in tens of degrees a second", () => {
    expect(rateAxes(params({ roll_rate: 20, pitch_rate: 18, yaw_rate: 9, rc_expo: 70 })).map((a) => Math.round(a.rate(1)))).toEqual([200, 180, 90]);
  });
});
