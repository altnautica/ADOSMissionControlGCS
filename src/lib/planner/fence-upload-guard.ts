/**
 * @module planner/fence-upload-guard
 * @description The one check every fence and rally upload passes: a fence the
 * plan's own mission crosses, and a rally point that fence forbids, stay off
 * the vehicle.
 * @license GPL-3.0-only
 */

import { buildValidationOptions, readValidationOptionsSnapshot } from "@/hooks/use-validation-options";
import type { Waypoint } from "@/lib/types";
import { fenceAndRallyIssues } from "@/lib/validation/fence-rules";
import type { ValidationOptions } from "@/lib/validation/issue-types";
import { validateMission } from "@/lib/validation/mission-validator";
import { useMissionStore } from "@/stores/mission-store";

/** Mission errors that mean the mission crosses the plan's own fence (its floor included). */
const FENCE_BREACH_CODES: Record<string, true> = {
  OUTSIDE_GEOFENCE: true,
  LEG_OUTSIDE_GEOFENCE: true,
  INSIDE_EXCLUSION_ZONE: true,
  LEG_CROSSES_EXCLUSION_ZONE: true,
  BELOW_MIN_ALTITUDE: true,
};

/** Errors that mean a rally point lies where the plan's own fence forbids flight. */
const RALLY_FENCE_CODES: Record<string, true> = {
  RALLY_OUTSIDE_GEOFENCE: true,
  RALLY_INSIDE_EXCLUSION_ZONE: true,
};

export interface FenceUploadPlan {
  waypoints: Waypoint[];
  /** The plan's validation options: its fence, rally points and altitude datums. */
  options: ValidationOptions;
}

export interface FenceUploadCheck {
  /** Blocking issues in the mission itself; 0 with no waypoints. */
  missionErrorCount: number;
  /** The mission flies through this fence: the fence must not be uploaded. */
  crossesFence: boolean;
  /** A rally point is where this fence forbids flight: the rally points must not be uploaded. */
  rallyOutsideFence: boolean;
}

export function checkFenceUpload({ waypoints, options }: FenceUploadPlan): FenceUploadCheck {
  const errors = waypoints.length > 0 ? validateMission(waypoints, options).errors : [];
  // With no separate hard ceiling, an altitude over the limit is over the fence ceiling.
  const ceilingIsFence = options.maxAltitude === undefined;
  return {
    missionErrorCount: errors.length,
    crossesFence: errors.some(
      (e) => FENCE_BREACH_CODES[e.code] === true || (ceilingIsFence && e.code === "ALTITUDE_EXCEEDED"),
    ),
    // Checked with or without a mission.
    rallyOutsideFence: fenceAndRallyIssues(options.geofence, options.rally ?? []).errors.some(
      (e) => RALLY_FENCE_CODES[e.code] === true,
    ),
  };
}

/** The open plan as the stores hold it now, for a check at the moment of upload. */
export function currentFenceUploadPlan(): FenceUploadPlan {
  return {
    waypoints: useMissionStore.getState().waypoints,
    options: buildValidationOptions(readValidationOptionsSnapshot()),
  };
}
