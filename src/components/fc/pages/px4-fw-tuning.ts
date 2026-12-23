/**
 * @module fc/pages/px4-fw-tuning
 * @description PX4's fixed-wing controllers: rates, attitude, speed and height, path.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";
import { airspeedOrder } from "./ordered";

const SpeedEnvelopeVisual = dynamic(() => import("@/components/fc/visuals/SpeedEnvelopeVisual").then((m) => m.SpeedEnvelopeVisual), { ssr: false });

/** P, I, D, feed-forward and limit of one axis, named the same on each. */
const axis = (prefix: string): FcFieldSpec[] => [
  { param: `${prefix}_P`, label: "gainP" }, { param: `${prefix}_I`, label: "gainI" }, { param: `${prefix}_D`, label: "gainD" },
  { param: `${prefix}_FF`, label: "gainFF" }, { param: `${prefix}_IMAX`, label: "gainIMax" },
];
export const px4FwTuningPage: FcPageSpec = {
  id: "px4-fw-tuning",
  title: "fwTuning",
  help: "fwTuningHelp",
  visual: SpeedEnvelopeVisual,
  search: ["tecs", "npfg", "bank angle", "climb rate", "wing"],
  problem: airspeedOrder,
  groups: [
    { id: "roll", title: "rollRate", fields: axis("FW_RR") },
    { id: "pitch", title: "pitchRate", fields: axis("FW_PR") },
    { id: "yaw", title: "yawRate", fields: axis("FW_YR") },
    { id: "attitude", title: "attitudeLimits", fields: fields("FW_R_TC", "FW_R_LIM", "FW_R_RMAX", "FW_P_TC", "FW_P_LIM_MAX", "FW_P_LIM_MIN", "FW_P_RMAX_POS", "FW_P_RMAX_NEG", "FW_Y_RMAX", "FW_PSP_OFF") },
    { id: "speeds", title: "airspeeds", fields: fields("FW_AIRSPD_TRIM", "FW_AIRSPD_MIN", "FW_AIRSPD_MAX", "FW_AIRSPD_STALL") },
    { id: "climb", title: "climbAndSink", fields: fields("FW_T_CLMB_MAX", "FW_T_CLMB_R_SP", "FW_T_SINK_MAX", "FW_T_SINK_MIN", "FW_T_SINK_R_SP") },
    { id: "energy", title: "energyControl", help: "energyControlHelp", match: /^FW_T_/ },
    { id: "throttle", title: "throttle", match: /^FW_THR_/ },
    { id: "path", title: "pathTracking", help: "pathTrackingHelp", match: /^NPFG_/ },
    { id: "wheel", title: "wheelSteering", match: /^FW_WR_/ },
  ],
};
