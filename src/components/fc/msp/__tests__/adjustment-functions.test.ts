import { describe, expect, it } from "vitest";
import { BF_ADJUSTMENTS, INAV_ADJUSTMENTS } from "../adjustment-functions";

/** Ordinals from each firmware's `adjustmentFunction_e`: the code written to the vehicle. */
describe("adjustment functions", () => {
  it.each([["RC rate", 1], ["Yaw P", 9], ["Rate profile", 12], ["Roll P", 18], ["Pitch feedforward", 30], ["LED profile", 34]] as const)(
    "Betaflight numbers %s as %i", (name, code) => expect(BF_ADJUSTMENTS[code]).toBe(name),
  );
  it.each([["RC rate", 1], ["Pitch and roll feedforward", 9], ["Yaw P", 18], ["Pitch rate", 23], ["Cruise throttle", 32], ["Position XY P", 39], ["VTX power", 53], ["Altitude response", 60]] as const)(
    "iNav numbers %s as %i", (name, code) => expect(INAV_ADJUSTMENTS[code]).toBe(name),
  );
});
