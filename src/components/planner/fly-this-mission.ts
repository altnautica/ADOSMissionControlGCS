/**
 * @module fly-this-mission
 * @description The planner's way out to flight once a mission is on the
 * drone: select it, open its Flight tab and ask the cockpit Launch sheet to
 * open with "start the mission" chosen and the plan's place class (open or
 * confined), which the sheet sets on the pilot before launch. The launch
 * itself stays behind the sheet's readiness checks and hold.
 * @license GPL-3.0-only
 */

import { openFlightScreen } from "@/components/cockpit/flight/open-flight-screen";
import { useLaunchRequestStore, type ResumeUpload } from "@/stores/launch-request-store";
import { useMissionStore } from "@/stores/mission-store";

/**
 * Route to `droneId`'s Flight tab with Launch set to start the mission;
 * `navigate` is the router's push. `resume` says the drone holds a resume
 * upload rather than the plan.
 */
export function flyThisMission(droneId: string, navigate: (href: string) => void, resume?: ResumeUpload): void {
  const placeClass = useMissionStore.getState().placeClass;
  openFlightScreen(droneId, () => {
    useLaunchRequestStore.getState().requestLaunch({ droneId, after: "mission", placeClass, resume });
    navigate("/");
  });
}
