/**
 * @module fc/pages/pid
 * @description The rate controllers: how hard each axis corrects. The groups follow the
 * connected vehicle; a VTOL has its hover gains first and the wing's after.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { fields } from "./field-labels";

const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });
const PidTools = dynamic(() => import("@/components/fc/pid/PidTools").then((m) => m.PidTools), { ssr: false });

const GAINS = [
  ["P", "gainP"], ["I", "gainI"], ["D", "gainD"], ["FF", "gainFF"], ["IMAX", "gainIMax"], ["FLTT", "filterTarget"], ["FLTE", "filterError"], ["FLTD", "filterD"],
] as const;
/** One ArduPilot rate controller; every one of them has the same terms. */
const gains = (prefix: string): FcFieldSpec[] => GAINS.map(([stem, label]) => ({ param: `${prefix}_${stem}`, label }));
const px4 = (prefix: string, limit: string): FcFieldSpec[] => [
  ...GAINS.slice(0, 4).map(([stem, label]) => ({ param: `${prefix}_${stem}`, label })),
  { param: `${prefix}_K`, label: "gainScale" }, { param: limit, label: "gainIMax" },
];
const COPTERS: VehicleClass[] = ["copter", "sub"];
/** An ArduPilot VTOL is a plane; its hover gains exist only while its lift motors are on. */
const PLANES: VehicleClass[] = ["plane", "vtol"];

export const pidPage: FcPageSpec = {
  id: "pid",
  title: "pid",
  help: "pidHelp",
  visual: ResponseVisual,
  tools: PidTools,
  search: ["gains", "rate controller", "p i d", "oscillation", "autotune"],
  // PX4 puts full airmode back to roll and pitch while the sticks can arm it.
  problem: (v) => (v.get("MC_AIRMODE") === 2 && v.get("MAN_ARM_GESTURE") === 1 ? { key: "airmodeNeedsNoGesture", params: ["MC_AIRMODE"] } : null),
  groups: [
    { id: "roll", title: "rollRate", firmware: ["ardupilot"], vehicleClasses: COPTERS, fields: gains("ATC_RAT_RLL") },
    { id: "pitch", title: "pitchRate", firmware: ["ardupilot"], vehicleClasses: COPTERS, fields: gains("ATC_RAT_PIT") },
    { id: "yaw", title: "yawRate", firmware: ["ardupilot"], vehicleClasses: COPTERS, fields: gains("ATC_RAT_YAW") },
    { id: "rates-more", title: "rateMore", firmware: ["ardupilot"], vehicleClasses: COPTERS, match: /^ATC_RAT_/ },

    { id: "hover-roll", title: "hoverRollRate", firmware: ["ardupilot"], vehicleClasses: PLANES, fields: gains("Q_A_RAT_RLL") },
    { id: "hover-pitch", title: "hoverPitchRate", firmware: ["ardupilot"], vehicleClasses: PLANES, fields: gains("Q_A_RAT_PIT") },
    { id: "hover-yaw", title: "hoverYawRate", firmware: ["ardupilot"], vehicleClasses: PLANES, fields: gains("Q_A_RAT_YAW") },
    { id: "wing-roll", title: "wingRollRate", firmware: ["ardupilot"], vehicleClasses: PLANES, fields: gains("RLL_RATE") },
    { id: "wing-pitch", title: "wingPitchRate", firmware: ["ardupilot"], vehicleClasses: PLANES, fields: gains("PTCH_RATE") },
    { id: "wing-yaw", title: "wingYaw", help: "wingYawHelp", firmware: ["ardupilot"], vehicleClasses: PLANES, fields: fields("YAW2SRV_SLIP", "YAW2SRV_INT", "YAW2SRV_DAMP", "YAW2SRV_RLL", "KFF_RDDRMIX", "YAW_RATE_ENABLE") },
    { id: "wing-response", title: "wingResponse", firmware: ["ardupilot"], vehicleClasses: PLANES, match: /^(RLL|PTCH)2SRV_/ },
    { id: "hover-autotune", title: "hoverAutotune", help: "autotuneModeHelp", firmware: ["ardupilot"], vehicleClasses: PLANES, match: /^Q_AUTOTUNE_/ },
    { id: "hover-more", title: "rateMore", firmware: ["ardupilot"], vehicleClasses: PLANES, match: /^(Q_A_RAT|RLL_RATE|PTCH_RATE|YAW_RATE)_/ },
    { id: "autotune", title: "autotune", help: "autotuneModeHelp", firmware: ["ardupilot"], vehicleClasses: ["copter", "plane"], match: /^AUTOTUNE_/ },

    { id: "steering", title: "steeringRate", firmware: ["ardupilot"], vehicleClasses: ["rover"], fields: gains("ATC_STR_RAT") },
    { id: "speed", title: "speedControl", firmware: ["ardupilot"], vehicleClasses: ["rover"], fields: gains("ATC_SPEED") },
    { id: "rover-more", title: "rateMore", firmware: ["ardupilot"], vehicleClasses: ["rover"], match: /^ATC_(STR_RAT|SPEED)_/ },

    { id: "filters", title: "gyroFilters", help: "gyroFiltersHelp", firmware: ["ardupilot"], fields: fields("INS_GYRO_FILTER", "INS_ACCEL_FILTER", "INS_HNTCH_FREQ", "INS_HNTCH_BW") },

    { id: "px4-roll", title: "rollRate", firmware: ["px4"], fields: px4("MC_ROLLRATE", "MC_RR_INT_LIM") },
    { id: "px4-pitch", title: "pitchRate", firmware: ["px4"], fields: px4("MC_PITCHRATE", "MC_PR_INT_LIM") },
    { id: "px4-yaw", title: "yawRate", firmware: ["px4"], fields: px4("MC_YAWRATE", "MC_YR_INT_LIM") },
    { id: "px4-more", title: "rateMore", firmware: ["px4"], fields: fields("MC_AIRMODE", "MC_BAT_SCALE_EN", "MC_YAW_TQ_CUTOFF", "THR_MDL_FAC") },
  ],
};
