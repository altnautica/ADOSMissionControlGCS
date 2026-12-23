/**
 * Firmware option names read as sentences, and nothing that is a name of its
 * own (a mode, a product, a protocol, a mission command) is taken apart.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { readableOption, readableOptions } from "../option-words";

describe("readableOption", () => {
  it.each([
    ["ArmOrDisarm", "Arm or disarm"],
    ["UseBest", "Use best"],
    ["FirstGPS", "First GPS"],
    ["Airborne4G", "Airborne 4G"],
    ["Channel5", "Channel 5"],
    ["Climb Or Descend", "Climb or descend"],
    ["LOITER Mode", "Loiter mode"],
    ["FIRST_ARM", "First arm"],
    ["actuator_1_max_toggle", "Actuator 1 max toggle"],
    ["send to all", "Send to all"],
    ["one arm", "One arm"],
    ["1Khz", "1 kHz"],
    ["4M", "4 Mbit/s"],
    ["L25W28P5", "25 × 28.5 m"],
    ["AUTO", "Automatic"],
    ["EnforcePreArmChecks", "Enforce pre-arm checks"],
    ["ATTI", "Attitude"],
    ["AT_LEAST", "At least"],
    ["ALLOW_BYPASS", "Allow bypass"],
    ["METRIC", "Metric"],
    ["MAH", "mAh"],
    ["Retry Landing(Normal Strictness)", "Retry Landing (Normal Strictness)"],
  ])("reads %s as %s", (documented, read) => {
    expect(readableOption(documented)).toBe(read);
  });

  it.each([
    "RTL or Land", "SmartRTL", "AltHold", "uBlox", "u-blox", "SToRM32", "6DoF", "BLHeli_S", "DroneCAN", "OneShot125", "H3_120", "MAVLink", "PWM",
    "RunCam Split", "Mount ROI Everest",
  ])("leaves %s alone", (name) => {
    expect(readableOption(name)).toBe(name);
  });

  it("does not lower one word of a title and leave the next", () => {
    expect(readableOption("Use Leaky Integrator Limit")).toBe("Use Leaky Integrator Limit");
  });

  it("keeps mission commands and the word after a full stop", () => {
    expect(readableOption("Fly HOME then land via DO_LAND_START mission item")).toBe("Fly home then land via DO_LAND_START mission item");
    expect(readableOption("Never on the ground. Throttle must be low")).toBe("Never on the ground. Throttle must be low");
  });

  it("gives one table one result, so a row does not change identity", () => {
    const documented = new Map([[0, "DoNotUse"]]);
    expect(readableOptions(documented)).toBe(readableOptions(documented));
    expect(readableOptions(documented).get(0)).toBe("Do not use");
  });

  it("tells two options with one name apart by their value", () => {
    expect([...readableOptions(new Map([[-1, "None"], [0, "None"], [1, "GPS"]])).values()]).toEqual(["None (-1)", "None (0)", "GPS"]);
  });
});
