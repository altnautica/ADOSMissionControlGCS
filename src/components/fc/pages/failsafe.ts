/**
 * @module fc/pages/failsafe
 * @description What the vehicle does when a link, the battery or its position
 * fails. Every vehicle has its own set: a plane has short and long failsafes,
 * a sub its hull sensors, PX4 one action per lost link.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { batteryOrder } from "./ordered";

const FailsafeVisual = dynamic(() => import("@/components/fc/visuals/FailsafeVisual").then((m) => m.FailsafeVisual), { ssr: false });

const PLANES: VehicleClass[] = ["plane", "vtol"];
const NOT_PLANES: VehicleClass[] = ["copter", "rover", "sub"];

const fields = (...params: string[]): FcFieldSpec[] => params.map((param) => ({ param }));
const on = (vehicleClasses: VehicleClass[], ...params: string[]): FcFieldSpec[] =>
  params.map((param) => ({ param, vehicleClasses }));
/** PX4 answers each lost link the same way: what to do, after how long, and in which modes not. */
const lost = (action: string, after: string, except?: string): FcFieldSpec[] => [
  { param: action, label: "lossAction" },
  { param: after, label: "lossDelay" },
  ...(except ? [{ param: except, label: "lossExceptions" }] : []),
];
const share = (param: string): FcFieldSpec => ({ param, scale: 100, step: 1, unit: "%" });

export const failsafePage: FcPageSpec = {
  id: "failsafe",
  title: "failsafe",
  help: "failsafeHelp",
  visual: FailsafeVisual,
  search: ["signal loss", "return to launch", "rtl", "link lost", "low battery"],
  problem: batteryOrder,
  groups: [
    {
      id: "radio", title: "radioLoss", help: "radioLossHelp", firmware: ["ardupilot"], vehicleClasses: NOT_PLANES,
      fields: [
        // A rover's switches the failsafe on; its action is the next one.
        ...on(["rover"], "FS_THR_ENABLE"),
        { param: "FS_THR_ENABLE", label: "lossAction", vehicleClasses: ["copter", "sub"] },
        { param: "FS_ACTION", label: "lossAction", vehicleClasses: ["rover"] },
        { param: "FS_THR_VALUE", label: "lostBelow" },
        { param: "RC_FS_TIMEOUT", label: "lossDelay", vehicleClasses: ["copter"] },
        { param: "FS_TIMEOUT", label: "lossDelay", vehicleClasses: ["rover"] },
      ],
    },
    {
      id: "signal", title: "radioLoss", help: "planeSignalHelp", firmware: ["ardupilot"], vehicleClasses: PLANES,
      fields: [
        ...fields("THR_FAILSAFE"), { param: "THR_FS_VALUE", label: "lostBelow" }, { param: "RC_FS_TIMEOUT", label: "lossDelay" },
        ...fields("FS_SHORT_ACTN", "FS_LONG_ACTN", "FS_LONG_TIMEOUT"),
      ],
    },
    {
      id: "pilot", title: "pilotInput", help: "pilotInputHelp", firmware: ["ardupilot"], vehicleClasses: ["sub"],
      fields: fields("FS_PILOT_INPUT", "FS_PILOT_TIMEOUT"),
    },
    {
      id: "gcs", title: "gcsLoss", firmware: ["ardupilot"],
      fields: [
        ...on(["rover"], "FS_GCS_ENABLE"),
        { param: "FS_GCS_ENABLE", label: "lossAction", vehicleClasses: ["copter", "sub"] },
        { param: "FS_GCS_TIMEOUT", label: "lossDelay", vehicleClasses: NOT_PLANES },
        ...on(PLANES, "FS_GCS_ENABL"),
      ],
    },
    {
      id: "battery", title: "batteryLevels", help: "batteryTriggersHelp", firmware: ["ardupilot"],
      fields: [
        ...fields("BATT_LOW_VOLT", "BATT_LOW_MAH", "BATT_FS_LOW_ACT", "BATT_CRT_VOLT", "BATT_CRT_MAH", "BATT_FS_CRT_ACT"),
        { param: "BATT_LOW_TIMER", label: "voltageLowFor" },
      ],
    },
    {
      id: "estimate", title: "positionLoss", help: "positionLossHelp", firmware: ["ardupilot"],
      fields: [
        { param: "FS_EKF_ACTION", label: "lossAction", vehicleClasses: NOT_PLANES },
        ...fields("FS_EKF_THRESH"), ...on(NOT_PLANES, "FS_CRASH_CHECK"),
        ...on(["copter"], "FS_VIBE_ENABLE", "FS_DR_ENABLE", "FS_DR_TIMEOUT"),
        ...on(["sub"], "FS_TERRAIN_ENAB"), ...on(["copter", "plane", "vtol", "sub"], "TERRAIN_ENABLE"),
      ],
    },
    {
      id: "hull", title: "hullSensors", firmware: ["ardupilot"], vehicleClasses: ["sub"],
      fields: fields("FS_LEAK_ENABLE", "FS_PRESS_ENABLE", "FS_PRESS_MAX", "FS_TEMP_ENABLE", "FS_TEMP_MAX"),
    },
    {
      id: "fence", title: "fenceBreach", help: "fenceBreachHelp", firmware: ["ardupilot"],
      fields: [{ param: "FENCE_ENABLE", label: "enabled" }, { param: "FENCE_ACTION", label: "fenceAction" }],
    },
    { id: "options", title: "failsafeOptions", firmware: ["ardupilot"], vehicleClasses: ["copter", "rover"], fields: fields("FS_OPTIONS") },
    { id: "switches", title: "rcSwitches", help: "rcSwitchesHelp", firmware: ["ardupilot"], match: /^RC\d+_OPTION$/ },

    { id: "px4-radio", title: "radioLoss", help: "exceptionsHelp", firmware: ["px4"], fields: lost("NAV_RCL_ACT", "COM_RC_LOSS_T", "COM_RCL_EXCEPT") },
    { id: "px4-gcs", title: "gcsLoss", help: "exceptionsHelp", firmware: ["px4"], fields: lost("NAV_DLL_ACT", "COM_DL_LOSS_T", "COM_DLL_EXCEPT") },
    { id: "px4-offboard", title: "offboardLoss", firmware: ["px4"], fields: lost("COM_OBL_RC_ACT", "COM_OF_LOSS_T") },
    {
      id: "px4-battery", title: "batteryLevels", help: "batteryLevelsShareHelp", firmware: ["px4"],
      fields: [
        { param: "COM_LOW_BAT_ACT", label: "lossAction" }, share("BAT_LOW_THR"), share("BAT_CRIT_THR"), share("BAT_EMERGEN_THR"),
        { param: "COM_FLTT_LOW_ACT", label: "flightTimeLow" },
      ],
    },
    {
      id: "px4-position", title: "positionLoss", firmware: ["px4"],
      fields: [
        ...fields("COM_POS_LOW_ACT", "COM_POS_LOW_EPH", "COM_POS_FS_EPH", "COM_VEL_FS_EVH"),
        { param: "COM_GNSSLOSS_ACT", label: "gnssLoss" }, { param: "SYS_HAS_NUM_GNSS", label: "gnssRequired" },
      ],
    },
    {
      id: "px4-reaction", title: "failsafeReaction", help: "failsafeReactionHelp", firmware: ["px4"],
      fields: [
        { param: "COM_FAIL_ACT_T", label: "reactionDelay" }, { param: "COM_ACT_FAIL_ACT", label: "actuatorFailure" },
        { param: "COM_IMB_PROP_ACT", label: "imbalancedPropeller" }, { param: "COM_WIND_MAX_ACT", label: "highWind" },
        { param: "COM_QC_ACT", label: "afterQuadchute", vehicleClasses: ["vtol"] },
      ],
    },
  ],
};
