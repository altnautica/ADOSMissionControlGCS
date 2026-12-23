import { describe, expect, it } from "vitest";
import { VIRTUAL_PARAMS } from "@/lib/protocol/msp/virtual-params";
import { BF_VIRTUAL_METADATA } from "@/lib/protocol/param-metadata/bf-virtual";

const option = (param: string, code: number) => BF_VIRTUAL_METADATA.get(param)?.values?.get(code);

/** Codes from the firmware's enums: a wrong name here puts another choice on the vehicle. */
describe("Betaflight parameter names", () => {
  it.each([
    ["BF_FS_PROCEDURE", 0, "Land"], ["BF_FS_PROCEDURE", 1, "Drop"], ["BF_FS_PROCEDURE", 2, "GPS rescue"],
    ["BF_MOTOR_PWM_PROTOCOL", 4, "BRUSHED"], ["BF_MOTOR_PWM_PROTOCOL", 7, "DSHOT600"], ["BF_MOTOR_PWM_PROTOCOL", 8, "PROSHOT1000"],
    ["BF_VTX_TYPE", 3, "SmartAudio"], ["BF_VTX_TYPE", 4, "Tramp"], ["BF_VTX_TYPE", 255, "None detected"],
    ["BF_MIXER", 3, "Quad X"], ["BF_MIXER", 26, "Quad X 1234"],
    ["BF_RATES_TYPE", 3, "ACTUAL"],
  ])("%s %i is %s", (param, code, name) => expect(option(param, code)).toBe(name));

  it("leaves out a code the firmware skips", () => {
    expect(BF_VIRTUAL_METADATA.get("BF_VTX_TYPE")?.values?.has(2)).toBe(false);
  });

  it.each([["BF_MOTOR_PWM_PROTOCOL", true], ["BF_PID_PROCESS_DENOM", true], ["BF_FEATURE_MASK", true], ["BF_GPS_PROVIDER", true], ["BF_PID_ROLL_P", undefined]])(
    "%s waits for a restart: %s", (param, waits) => expect(BF_VIRTUAL_METADATA.get(param)?.rebootRequired).toBe(waits),
  );

  it("covers every parameter the link carries", () => {
    expect([...VIRTUAL_PARAMS.keys()].filter((name) => !BF_VIRTUAL_METADATA.has(name))).toEqual([]);
  });
});
