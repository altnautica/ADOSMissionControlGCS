/**
 * @license GPL-3.0-only
 *
 * A parameter file is applied in the names and units of the vehicle it goes to:
 * another release's, the ArduPilot names this app once exported PX4 under, and
 * the words a Betaflight or iNav command line writes.
 */

import { describe, expect, it, vi } from "vitest";
import { parseParamFile } from "@/lib/formats/param-file-parser";
import { PX4Handler } from "@/lib/protocol/firmware/px4";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import type { DroneProtocol } from "@/lib/protocol/types";
import { importParams } from "../import-params";

const vehicle = (over: Partial<DroneProtocol> = {}) => ({ facets: {}, ...over }) as DroneProtocol;
const px4 = vehicle({ getFirmwareHandler: () => new PX4Handler() });
const load = (text: string, names: string[], protocol = vehicle(), metadata = new Map<string, ParamMetadata>()) =>
  importParams(parseParamFile(text), protocol, new Set(names), metadata);
const values = async (...args: Parameters<typeof load>) => Object.fromEntries((await load(...args)).params.map((p) => [p.name, p.value]));

vi.mock("@/lib/protocol/param-metadata/bf-settings", () => ({
  loadBfSettingsMetadata: async () => new Map([["pilot_name", {}], ["small_angle", {}]]),
}));

describe("a file from another release", () => {
  it("is scaled where the rename changed the unit, in both directions", async () => {
    expect(await values("RTL_ALT 1550", ["RTL_ALT_M"])).toEqual({ RTL_ALT_M: 15.5 });
    expect(await values("RTL_ALT_M 1.1", ["RTL_ALT"])).toEqual({ RTL_ALT: 110 });
    expect(await values("PSC_JERK_XY 5", ["PSC_NE_JERK"])).toEqual({ PSC_NE_JERK: 5 });
  });
  it("leaves a parameter the vehicle lacks under its own name", async () => {
    expect(await values("FENCE_ALT_MAX 100", ["RTL_ALT_M"])).toEqual({ FENCE_ALT_MAX: 100 });
  });
});

describe("a PX4 file with ArduPilot names", () => {
  const names = ["MC_ROLLRATE_P", "MPC_XY_CRUISE", "SYS_AUTOSTART", "CA_ROTOR_COUNT"];
  it("is mapped when the rest of the file is this vehicle's", async () => {
    expect(await values("ATC_RAT_RLL_P 0.15\nMPC_XY_CRUISE 5\nSYS_AUTOSTART 4001", names, px4))
      .toEqual({ MC_ROLLRATE_P: 0.15, MPC_XY_CRUISE: 5, SYS_AUTOSTART: 4001 });
  });
  it("is not when it comes from an ArduPilot vehicle", async () => {
    expect(await values("ATC_RAT_RLL_P 0.15\nARMING_CHECK 1\nWP_SPD 5", names, px4)).toHaveProperty("ATC_RAT_RLL_P", 0.15);
  });
});

describe("a command-line dump", () => {
  const meta = new Map([["BF_MOTOR_PWM_PROTOCOL", { values: new Map([[7, "DSHOT600"]]) } as ParamMetadata]]);
  it("finds Betaflight settings under the app's names and reads their options", async () => {
    const { params, words } = await load("# dump\nfeature GPS\naux 0 0 0 1300 2100 0\nset motor_pwm_protocol = DSHOT600\nset p_roll = 47\nset pilot_name = ACE", ["BF_MOTOR_PWM_PROTOCOL", "BF_PID_ROLL_P"], vehicle(), meta);
    expect(params).toEqual([{ name: "BF_PID_ROLL_P", value: 47 }, { name: "BF_MOTOR_PWM_PROTOCOL", value: 7 }]);
    expect(words).toEqual(["pilot_name"]);
  });
  it("takes iNav's option numbers from the board, not from the documentation of another release", async () => {
    const inav = vehicle({ facets: { inav: { settings: { getSettingInfo: async () => ({ min: 0, enumValues: ["UBLOX", "MSP"] }) } } } as unknown as DroneProtocol["facets"] });
    const bundled = new Map([["gps_provider", { values: new Map([[1, "UBLOX7"], [2, "MSP"]]) } as ParamMetadata]]);
    expect(await values("set gps_provider = msp", ["gps_provider"], inav, bundled)).toEqual({ gps_provider: 1 });
  });
  it("lists a text setting that holds digits as text, not as missing on the vehicle", async () => {
    const getSettingInfo = async (name: string) => {
      if (name !== "sim_pin") throw new Error("refused");
      return { type: 6 };
    };
    const inav = vehicle({ facets: { inav: { settings: { getSettingInfo } } } as unknown as DroneProtocol["facets"] });
    const { params, words } = await load("set sim_pin = 0000\nset old_setting = 3\nset gps_provider = 1", ["gps_provider"], inav);
    expect(words).toEqual(["sim_pin"]);
    expect(params).toEqual([{ name: "old_setting", value: 3 }, { name: "gps_provider", value: 1 }]);
  });
  it("does not call a Betaflight setting missing that only the command line reaches", async () => {
    const board = vehicle({ getVehicleInfo: () => ({ firmwareType: "betaflight" }) } as unknown as Partial<DroneProtocol>);
    const { params, words } = await load("set pilot_name = 1234\nset small_angle = 25\nset p_roll = 47\nset never_was = 1", ["BF_PID_ROLL_P"], board);
    expect(words).toEqual(["pilot_name", "small_angle"]);
    expect(params).toEqual([{ name: "BF_PID_ROLL_P", value: 47 }, { name: "never_was", value: 1 }]);
  });
  it("takes the settings of the profiles that were in use", async () => {
    const dump = "set gps_provider = 0\nbattery_profile 1\nset nav_mc_hover_thr = 1500\nbattery_profile 2\nset nav_mc_hover_thr = 1300\n# restore\nbattery_profile 1";
    expect(await values(dump, ["nav_mc_hover_thr", "gps_provider"])).toEqual({ gps_provider: 0, nav_mc_hover_thr: 1500 });
  });
});
