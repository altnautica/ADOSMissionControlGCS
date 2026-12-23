/**
 * @license GPL-3.0-only
 *
 * PX4 lowers a setting above its limit as soon as it arrives, so on the way
 * from one valid set to another no value may pass its limit.
 */

import { describe, expect, it } from "vitest";
import { inWriteOrder, PX4_HOVER_LIMITS, PX4_SPEED_LIMITS } from "../write-order";

type Change = [name: string, from: number, to: number];

/** What PX4 holds after the writes, lowering or raising into the limits after each one. */
function heldAfter(changes: readonly Change[]): Record<string, number> {
  const held = Object.fromEntries(changes.map(([name, from]) => [name, from]));
  for (const { name, value } of inWriteOrder(changes.map(([name, oldValue, value]) => ({ name, value, oldValue })))) {
    held[name] = value;
    for (const { below, above } of [...PX4_SPEED_LIMITS, ...PX4_HOVER_LIMITS]) {
      if (held[below] > held[above]) held[above === "MPC_THR_HOVER" ? above : below] = held[above === "MPC_THR_HOVER" ? below : above];
    }
  }
  return held;
}

describe("write order of settings under a limit", () => {
  const cases: [string, Change[]][] = [
    ["raising a speed and its limit", [["MPC_XY_CRUISE", 5, 14], ["MPC_VEL_MANUAL", 10, 13], ["MPC_XY_VEL_MAX", 12, 15]]],
    ["lowering a speed and its limit", [["MPC_XY_VEL_MAX", 15, 8], ["MPC_XY_CRUISE", 14, 7]]],
    ["raising the whole throttle range", [["MPC_THR_MIN", 0.1, 0.5], ["MPC_THR_HOVER", 0.3, 0.6], ["MPC_THR_MAX", 0.4, 0.9]]],
    ["lowering the whole throttle range", [["MPC_THR_MAX", 0.9, 0.4], ["MPC_THR_HOVER", 0.6, 0.3], ["MPC_THR_MIN", 0.5, 0.1]]],
  ];
  it.each(cases)("%s keeps every value", (_, changes) => {
    expect(heldAfter(changes)).toEqual(Object.fromEntries(changes.map(([name, , to]) => [name, to])));
  });

  it("leaves everything else in the order it was given", () => {
    const entries = ["B", "MPC_XY_CRUISE", "A"].map((name) => ({ name, value: 1, oldValue: 0 }));
    expect(inWriteOrder(entries)).toEqual(entries);
  });
});
