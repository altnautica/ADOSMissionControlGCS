/**
 * @license GPL-3.0-only
 *
 * A motor test names a motor and sends the position that spins it. ArduPilot's
 * positions run clockwise from the front right, so the two differ on most frames.
 */

import { describe, expect, it } from "vitest";
import { motorTestPlan, type MotorTestPlan } from "../motor-test-plan";

const params = (entries: Record<string, number>) => ({
  get: (name: string) => entries[name],
  has: (name: string) => name in entries,
});
const COPTER = { vehicleClass: "copter", vehicleType: 2 } as const;
const PLANE = { vehicleClass: "plane", vehicleType: 1 } as const;
/** Motor number to position. */
const positions = (plan: MotorTestPlan) =>
  Object.fromEntries(plan.targets.flatMap((o) => ("motor" in o ? [[o.motor, o.position]] : [])));

describe("motor test plan", () => {
  it("spins motor 2 of a quad X by its third position", () => {
    const plan = motorTestPlan(COPTER, params({ FRAME_CLASS: 1, FRAME_TYPE: 1 }));
    expect(positions(plan)).toEqual({ 1: 1, 2: 3, 3: 4, 4: 2 });
    expect(plan.targets[1]).toEqual({ position: 3, motor: 2, place: "rearLeft" });
  });

  it("offers every motor of a frame with more than eight, and no yaw servo", () => {
    expect(motorTestPlan(COPTER, params({ FRAME_CLASS: 14, FRAME_TYPE: 1 })).targets).toHaveLength(10);
    // Position 3 of a tricopter moves its yaw servo.
    expect(positions(motorTestPlan(COPTER, params({ FRAME_CLASS: 7, FRAME_TYPE: 0 })))).toEqual({ 1: 1, 2: 4, 4: 2 });
  });

  it("reads the lift frame of a quadplane, and offers nothing on a plain plane", () => {
    const quad = params({ Q_ENABLE: 1, Q_FRAME_CLASS: 1, Q_FRAME_TYPE: 12 });
    expect(positions(motorTestPlan(PLANE, quad))).toEqual({ 1: 2, 2: 1, 3: 3, 4: 4 });
    expect(motorTestPlan(PLANE, params({ Q_ENABLE: 0 })).kind).toBe("none");
  });

  it("offers positions, not motor numbers, while the frame is not known", () => {
    for (const held of [null, params({ FRAME_CLASS: 15, FRAME_TYPE: 0 })]) {
      const plan = motorTestPlan(COPTER, held);
      expect(plan.kind).toBe("positions");
      expect(plan.targets.some((o) => "motor" in o)).toBe(false);
    }
  });

  it("names a rover's drives, although its frame class reads like a quad's", () => {
    const plan = motorTestPlan({ vehicleClass: "rover", vehicleType: 10 }, params({ FRAME_CLASS: 1, FRAME_TYPE: 0 }));
    expect(plan.targets).toEqual([
      { position: 1, drive: "throttle" }, { position: 2, drive: "steering" },
      { position: 3, drive: "leftThrottle" }, { position: 4, drive: "rightThrottle" },
    ]);
  });

  it("offers no test to a sub or a helicopter", () => {
    expect(motorTestPlan({ vehicleClass: "sub", vehicleType: 12 }, null).kind).toBe("unsupported");
    expect(motorTestPlan({ vehicleClass: "copter", vehicleType: 4 }, null).kind).toBe("unsupported");
    expect(motorTestPlan(COPTER, params({ FRAME_CLASS: 11, FRAME_TYPE: 0 })).kind).toBe("unsupported");
  });
});
