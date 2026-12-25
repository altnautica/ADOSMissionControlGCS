/**
 * @license GPL-3.0-only
 *
 * Validation sees the plan as it is flown: with the transit legs an upload
 * adds, and with the height a return is really made at. Every issue still
 * names a waypoint the planner shows.
 */

import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";

import messages from "../../../../locales/en.json";
import { checkFenceUpload } from "@/lib/planner/fence-upload-guard";
import type { PlanVehicleProfile, Waypoint } from "@/lib/types";
import type { ValidationOptions } from "../issue-types";
import { flownPlan, validateMission } from "../mission-validator";

const COPTER: PlanVehicleProfile = { autopilot: "ardupilot", vehicleClass: "copter" };
const PLANE: PlanVehicleProfile = { autopilot: "ardupilot", vehicleClass: "plane" };
const issueMessages: Record<string, string> = messages.planner.issue;
const t = createTranslator({ locale: "en", messages: issueMessages });

const north = (m: number) => ({ lat: 12.97 + m / 111_195, lon: 77.59 });
const ground = { groundElevation: 100 };
const plan: Waypoint[] = [
  { id: "t", ...north(0), alt: 30, command: "TAKEOFF", ...ground },
  { id: "a", ...north(200), alt: 50, ...ground },
  { id: "b", ...north(400), alt: 50, ...ground },
  { id: "r", ...north(400), alt: 0, command: "RTL", ...ground },
];
const under80: ValidationOptions = { profile: COPTER, geofence: { maxAltitude: 80 } };

describe("a transit altitude over the fence", () => {
  it("blocks the plan and names the planner's own waypoints", () => {
    expect(validateMission(plan, under80).valid).toBe(true);

    const result = validateMission(plan, { ...under80, transitAltM: 100 });
    const over = result.errors.filter((e) => e.code === "ALTITUDE_EXCEEDED");
    expect(over.map((e) => [e.waypointIndex, e.waypointId])).toEqual([[0, "t"], [1, "a"], [2, "b"]]);
    expect(over.every((e) => e.transit)).toBe(true);
    for (const e of result.errors) {
      expect(e.message).toMatch(new RegExp(`^WP${(e.waypointIndex ?? -1) + 1}\\b`));
      expect(t(e.text.key, e.text.params)).toBe(e.message);
    }
  });

  it("keeps the fence off the vehicle", () => {
    expect(checkFenceUpload({ waypoints: plan, options: under80 }).crossesFence).toBe(false);
    expect(checkFenceUpload({ waypoints: plan, options: { ...under80, transitAltM: 100 } }).crossesFence).toBe(true);
  });

  it("reports the legal ceiling too, and a clear transit adds nothing", () => {
    const high = validateMission(plan, { profile: COPTER, advisoryCeiling: 120, transitAltM: 150 });
    expect(high.warnings.some((w) => w.code === "ALTITUDE_ABOVE_LIMIT")).toBe(true);
    const codes = (o: ValidationOptions) => {
      const r = validateMission(plan, o);
      return [...r.errors, ...r.warnings].map((i) => i.code).sort();
    };
    expect(codes({ ...under80, transitAltM: 70 })).toEqual(codes(under80));
  });

  it("counts later waypoints as the planner numbers them", () => {
    const outside: Waypoint[] = plan.map((w) => (w.id === "b" ? { ...w, lon: 77.7 } : w));
    const result = validateMission(outside, {
      profile: COPTER, transitAltM: 100, geofence: { circleCenter: [12.97, 77.59], circleRadius: 1000 },
    });
    const fence = result.errors.filter((e) => e.code === "OUTSIDE_GEOFENCE" && e.waypointId === "b");
    expect(fence).toHaveLength(1);
    expect(fence[0]).toMatchObject({ waypointIndex: 2 });
    expect(fence[0].message).toMatch(/^WP3:/);
  });

  it("checks the ground under the leg flown at transit height", () => {
    const options: ValidationOptions = { profile: COPTER, transitAltM: 100, home: { ...north(0), groundElevation: 100 } };
    const [takeoff, out] = flownPlan(plan, options);
    const result = validateMission(plan, {
      ...options,
      legGroundProfiles: new Map([[`${takeoff.id}>${out.id}`, [100, 230, 100]]]),
    });
    expect(result.errors.find((e) => e.code === "LEG_TERRAIN_CLEARANCE")).toMatchObject({
      waypointId: "t", leg: { toWaypointId: "a" },
    });
  });
});

describe("the return height over terrain", () => {
  const rtl = (over: Partial<ValidationOptions>, waypoints = hill) =>
    validateMission(waypoints, { profile: COPTER, minTerrainClearance: 5, ...over }).errors.find(
      (e) => e.code === "RTL_ALTITUDE_LOW",
    );
  /** Ground 11 m above home under the work area. */
  const hill: Waypoint[] = plan.map((w) =>
    w.id === "t" ? w : { ...w, groundElevation: 111, ...(w.command ? {} : { alt: 60 }) },
  );

  it("a copter returns at the height it is at, a plane at its return altitude", () => {
    expect(rtl({ rtlAltitude: 15 })).toBeUndefined();
    expect(rtl({ rtlAltitude: 15, profile: PLANE })).toBeDefined();
  });

  it("checks the fence-capped height, not the configured one", () => {
    // A low waypoint beyond a 60 m hill.
    const beyond: Waypoint[] = [
      plan[0],
      { id: "h", ...north(200), alt: 90, groundElevation: 160 },
      { id: "low", ...north(400), alt: 30, groundElevation: 100 },
      { ...plan[3] },
    ];
    expect(rtl({ rtlAltitude: 100 }, beyond)).toBeUndefined();
    expect(rtl({ rtlAltitude: 100, returnCeilingM: 48 }, beyond)).toMatchObject({ waypointId: "h" });
  });

  it("ignores high ground beyond where a low return starts", () => {
    const far: Waypoint[] = [
      plan[0],
      { id: "low", ...north(100), alt: 30, groundElevation: 100 },
      { id: "high", ...north(400), alt: 90, groundElevation: 160 },
      { ...plan[3], groundElevation: 100 },
    ];
    expect(rtl({ rtlAltitude: 15 }, far)).toBeUndefined();
  });
});
