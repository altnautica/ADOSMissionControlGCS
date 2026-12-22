/**
 * @module fc/pages/ap-rover-drive
 * @description How fast a rover or boat drives, turns and stops.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const SpeedRampVisual = dynamic(() => import("@/components/fc/visuals/SpeedRampVisual").then((m) => m.SpeedRampVisual), { ssr: false });

export const roverDrivePage: FcPageSpec = {
  id: "ap-rover-drive",
  title: "driving",
  help: "drivingHelp",
  visual: SpeedRampVisual,
  search: ["cruise speed", "turn radius", "pivot turn", "braking", "steering"],
  groups: [
    { id: "speed", title: "drivingSpeed", fields: fields("CRUISE_SPEED", "CRUISE_THROTTLE", "SPEED_MAX", "WP_SPEED", "RTL_SPEED") },
    { id: "accel", title: "startAndStop", fields: fields("ATC_ACCEL_MAX", "ATC_DECEL_MAX", "ATC_BRAKE", "ATC_STOP_SPEED", "WP_ACCEL", "WP_JERK") },
    { id: "turn", title: "turning", fields: fields("TURN_RADIUS", "ATC_TURN_MAX_G", "ATC_STR_ANG_P", "ATC_STR_RAT_MAX", "ATC_STR_ACC_MAX", "ATC_STR_DEC_MAX", "ACRO_TURN_RATE") },
    { id: "pivot", title: "pivotTurns", help: "pivotTurnsHelp", match: /^WP_PIVOT_/ },
    { id: "waypoint", title: "atWaypoint", match: /^(WP|LOIT)_/ },
  ],
};
