/**
 * @module cockpit/v2/use-resumed-from
 * @description The waypoint a just-uploaded resume mission continues from,
 * while the launch request that carried it still applies: for the drone it was
 * uploaded to, and until the plan it was built from is edited.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";

import { usePlanVehicleProfile } from "@/hooks/use-plan-profile";
import { missionContentHash } from "@/lib/mission-upload";
import type { ResumeUpload } from "@/stores/launch-request-store";
import { useMissionStore } from "@/stores/mission-store";
import { planWireSettings } from "@/stores/mission-transfer";
import { usePlannerStore } from "@/stores/planner-store";

export function useResumedFrom(resume: ResumeUpload | null, uploadedTo: string, droneId: string): number | null {
  const waypoints = useMissionStore((s) => s.waypoints);
  const transitAltM = useMissionStore((s) => s.transitAltM);
  const plannedHome = useMissionStore((s) => s.plannedHome);
  const vehicleProfile = usePlanVehicleProfile(droneId);
  // The hash reads the planner defaults, so a change to them is a plan edit too.
  const defaultFrame = usePlannerStore((s) => s.defaultFrame);
  const defaultSpeed = usePlannerStore((s) => s.defaultSpeed);
  return useMemo(() => {
    void defaultFrame;
    void defaultSpeed;
    if (!resume || uploadedTo !== droneId) return null;
    const planHash = missionContentHash(waypoints, planWireSettings({ transitAltM, plannedHome, vehicleProfile }));
    return planHash === resume.planHash ? resume.fromWaypoint : null;
  }, [resume, uploadedTo, droneId, waypoints, transitAltM, plannedHome, vehicleProfile, defaultFrame, defaultSpeed]);
}
