/**
 * @module validation/rtl-rules
 * @description Whether a return to launch clears the ground on its way back.
 *
 * A multirotor returns at the higher of its current height and the configured
 * return altitude, the latter capped by an altitude fence. Each waypoint is
 * therefore checked at the height a return started there flies, over the
 * sampled ground no farther from home than that waypoint. Any other vehicle
 * returns at the configured altitude from anywhere, so that height is checked
 * against the highest ground the mission sampled.
 *
 * @license GPL-3.0-only
 */

import type { Waypoint } from "@/lib/types";
import type { ResolvedAltitude } from "@/lib/mission/altitude-frame";
import { TERMINAL_COMMANDS } from "@/lib/mission/landing-sequence";
import { rtlCruiseAltitude } from "@/lib/mission/rtl-target";
import { haversineDistance } from "@/lib/geo/distance";
import { isPositionedFlown } from "./leg-terrain";
import type { ValidationIssue, ValidationOptions, WaypointNumber } from "./issue-types";

export interface RtlClearanceInput {
  waypoints: readonly Waypoint[];
  resolved: readonly ResolvedAltitude[];
  options: ValidationOptions | undefined;
  homeLat: number | undefined;
  homeLon: number | undefined;
  homeGroundElevation: number | undefined;
  minClearance: number;
  no: WaypointNumber;
}

interface ReturnLeg {
  /** Return height above home, metres. */
  cruiseM: number;
  /** Horizontal reach of the return around home, metres. */
  reachM: number;
}

/** The heights a return may be flown at, and how far from home each starts. */
function returnLegs(input: RtlClearanceInput, rtlAltitude: number, fromHome: (wp: Waypoint) => number): ReturnLeg[] {
  const { waypoints, resolved, options } = input;
  if (options?.profile?.vehicleClass !== "copter") return [{ cruiseM: rtlAltitude, reachM: Infinity }];
  return waypoints.flatMap((wp, i) => {
    if (!isPositionedFlown(wp) || TERMINAL_COMMANDS[wp.command ?? "WAYPOINT"]) return [];
    // An unresolved height counts as low: the return then only climbs to its own altitude.
    return [{
      cruiseM: rtlCruiseAltitude(resolved[i].aboveHome ?? 0, rtlAltitude, options.returnCeilingM),
      reachM: fromHome(wp),
    }];
  });
}

/** The blocking issue for the return with the least clearance, if one is too low. */
export function rtlClearanceIssues(input: RtlClearanceInput): ValidationIssue[] {
  const { waypoints, options, homeLat, homeLon, homeGroundElevation, minClearance, no } = input;
  if (options?.rtlAltitude === undefined || homeGroundElevation === undefined) return [];
  // Without a home position every sample may lie on the way back.
  const fromHome = (wp: Waypoint) =>
    homeLat === undefined || homeLon === undefined ? 0 : haversineDistance(homeLat, homeLon, wp.lat, wp.lon);

  let worst: { clearance: number; cruiseM: number; index: number; ground: number } | null = null;
  for (const leg of returnLegs(input, options.rtlAltitude, fromHome)) {
    for (let i = 0; i < waypoints.length; i++) {
      const ground = waypoints[i].groundElevation;
      if (ground === undefined || !Number.isFinite(ground) || fromHome(waypoints[i]) > leg.reachM) continue;
      const clearance = homeGroundElevation + leg.cruiseM - ground;
      if (!worst || clearance < worst.clearance) worst = { clearance, cruiseM: leg.cruiseM, index: i, ground };
    }
  }
  if (!worst || worst.clearance >= minClearance) return [];

  const cruise = Math.round(worst.cruiseM);
  const ground = Math.round(worst.ground);
  const wpNumber = no(worst.index);
  // Under a metre, a rounded figure reads "0m" or "-0m": keep one decimal.
  const size = Math.abs(worst.clearance);
  const metres = size < 1 ? Math.round(size * 10) / 10 : Math.round(size);
  const at = {
    severity: "blocking" as const,
    code: "RTL_ALTITUDE_LOW",
    waypointIndex: worst.index,
    waypointId: waypoints[worst.index].id,
  };
  if (worst.clearance < 0) {
    return [{
      ...at,
      message: `RTL altitude ${cruise}m above home is ${metres}m below the highest terrain on the return path (WP${wpNumber}, ${ground}m MSL)`,
      text: { key: "rtlAltitudeBelowTerrain", params: { v0: cruise, v1: metres, v2: wpNumber, v3: ground } },
    }];
  }
  return [{
    ...at,
    message: `RTL altitude ${cruise}m above home clears the highest terrain on the return path (WP${wpNumber}, ${ground}m MSL) by only ${metres}m (min: ${minClearance}m)`,
    text: { key: "rtlAltitudeMAboveHomeClears", params: { v0: cruise, v1: wpNumber, v2: ground, v3: metres, v4: minClearance } },
  }];
}
