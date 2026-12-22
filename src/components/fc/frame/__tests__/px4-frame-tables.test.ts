/**
 * @license GPL-3.0-only
 *
 * The PX4 airframe picker writes raw numbers to the flight controller, so they
 * must be PX4's own SYS_AUTOSTART ids from the ROMFS airframe scripts.
 */

import { describe, it, expect } from "vitest";

import { PX4_AIRFRAMES } from "../px4-airframes";

function airframeId(name: string): number | undefined {
  return PX4_AIRFRAMES.find((a) => a.name === name)?.id;
}

describe("PX4 airframe ids", () => {
  it("selects the airframes PX4 ships under these ids", () => {
    expect(airframeId("Generic Helicopter")).toBe(16001);
    expect(airframeId("Generic Quadrotor +")).toBe(5001);
    expect(airframeId("Generic Hexarotor +")).toBe(7001);
    expect(airframeId("Generic Octorotor +")).toBe(9001);
    expect(airframeId("Holybro QAV250")).toBe(4052);
    expect(airframeId("Aion Robotics R1")).toBe(50001);
  });

  it("offers each id once", () => {
    const ids = PX4_AIRFRAMES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
