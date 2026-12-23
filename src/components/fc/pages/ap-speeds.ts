/**
 * @module fc/pages/ap-speeds
 * @description How fast the vehicle flies a mission, holds, returns and lands.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";
import { labelled, weathervane } from "./fields";

const SpeedRampVisual = dynamic(() => import("@/components/fc/visuals/SpeedRampVisual").then((m) => m.SpeedRampVisual), { ssr: false });
const ReturnVisual = dynamic(() => import("@/components/fc/visuals/ReturnVisual").then((m) => m.ReturnVisual), { ssr: false });
/** ArduSub keeps its pilot speeds in centimetres. */
const cm = (param: string, label: string, unit = "m/s"): FcFieldSpec => ({ param, label, scale: 0.01, step: 0.05, unit });

const SEARCH = ["waypoint speed", "loiter speed", "climb speed", "descent speed"];
const mission: FcGroupSpec = {
  id: "mission", title: "missionSpeeds",
  fields: fields("WP_SPD", "WP_SPD_UP", "WP_SPD_DN", "WP_ACC", "WP_ACC_Z", "WP_RADIUS_M", "WP_YAW_BEHAVIOR"),
};
const loiter: FcGroupSpec = { id: "hold", title: "loiter", help: "loiterHelp", match: /^LOIT_/ };
const missionMore: FcGroupSpec = { id: "mission-more", title: "missionMore", match: /^WP_/ };

export const speedsPage: FcPageSpec = {
  id: "ap-speeds",
  title: "speeds",
  help: "speedsHelp",
  visual: ReturnVisual,
  search: [...SEARCH, "return altitude", "landing speed", "circle", "orbit", "weathervane", "smart rtl"],
  groups: [
    mission,
    { id: "return", title: "returnHome", fields: fields("RTL_ALT_M", "RTL_ALT_TYPE", "RTL_CLIMB_MIN_M", "RTL_SPEED_MS", "RTL_LOIT_TIME", "RTL_ALT_FINAL_M", "RTL_CONE_SLOPE", "RTL_OPTIONS") },
    { id: "smart-return", title: "smartReturn", help: "smartReturnHelp", match: /^SRTL_/, fields: labelled({ SRTL_OPTIONS: "options", SRTL_ACCURACY: "pathAccuracy", SRTL_POINTS: "pathPoints" }) },
    { id: "landing", title: "landing", fields: fields("LAND_SPD_HIGH_MS", "LAND_ALT_LOW_M", "LAND_SPD_MS", "LAND_REPOSITION") },
    loiter,
    { id: "pilot", title: "pilotSpeeds", match: /^PILOT_/ },
    { id: "circle", title: "circleMode", match: /^CIRCLE_/, fields: labelled({ CIRCLE_RADIUS_M: "circleRadius", CIRCLE_RATE: "turnRate", CIRCLE_OPTIONS: "options" }) },
    { id: "wind", title: "weathervane", help: "weathervaneHelp", match: /^WVANE_/, fields: weathervane("WVANE") },
    missionMore,
  ],
};

/** A sub neither returns nor lands. */
export const subSpeedsPage: FcPageSpec = {
  id: "ap-speeds",
  title: "speeds",
  help: "subSpeedsHelp",
  visual: SpeedRampVisual,
  search: SEARCH,
  groups: [
    mission,
    {
      id: "pilot", title: "pilotSpeeds",
      fields: [cm("PILOT_SPEED", "horizontalSpeed"), cm("PILOT_SPEED_UP", "climbSpeed"), cm("PILOT_SPEED_DN", "descentSpeed"), cm("PILOT_ACCEL_Z", "verticalAcceleration", "m/s²"), ...fields("PILOT_THR_FILT")],
    },
    loiter,
    missionMore,
  ],
};
