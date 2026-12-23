/**
 * @module fc/pages/px4-flight-behavior
 * @description How fast a PX4 multicopter flies and how sharply it starts, stops and
 * turns.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";
import { px4LimitOrder } from "./ordered";

const SpeedRampVisual = dynamic(() => import("@/components/fc/visuals/SpeedRampVisual").then((m) => m.SpeedRampVisual), { ssr: false });

export const px4FlightBehaviorPage: FcPageSpec = {
  id: "px4-flight-behavior",
  title: "flightBehavior",
  help: "flightBehaviorHelp",
  visual: SpeedRampVisual,
  search: ["cruise speed", "acceleration", "jerk", "tilt", "stick feel"],
  problem: px4LimitOrder,
  groups: [
    { id: "speed", title: "speedLimits", fields: fields("MPC_XY_CRUISE", "MPC_VEL_MANUAL", "MPC_XY_VEL_MAX", "MPC_Z_V_AUTO_UP", "MPC_Z_V_AUTO_DN", "MPC_Z_VEL_MAX_UP", "MPC_Z_VEL_MAX_DN") },
    { id: "accel", title: "acceleration", help: "accelerationHelp", fields: fields("MPC_ACC_HOR", "MPC_ACC_HOR_MAX", "MPC_ACC_UP_MAX", "MPC_ACC_DOWN_MAX", "MPC_JERK_AUTO", "MPC_JERK_MAX") },
    { id: "tilt", title: "tiltAndYaw", fields: fields("MPC_TILTMAX_AIR", "MPC_TILTMAX_LND", "MPC_MAN_TILT_MAX", "MPC_MAN_Y_MAX", "MPC_YAWRAUTO_MAX", "MPC_YAW_MODE") },
    { id: "sticks", title: "stickFeel", fields: fields("MPC_POS_MODE", "MPC_XY_MAN_EXPO", "MPC_Z_MAN_EXPO", "MPC_YAW_EXPO", "MPC_HOLD_DZ", "MPC_AUTO_NUDGING", "MPC_HOLD_MAX_XY", "MPC_HOLD_MAX_Z") },
    { id: "takeoff", title: "takeoff", fields: fields("MPC_TKO_SPEED", "MPC_TKO_RAMP_T", "MPC_THR_HOVER", "MPC_USE_HTE", "MPC_THR_MIN", "MPC_THR_MAX") },
    { id: "horizontal", title: "holdHorizontal", help: "positionGainsHelp", fields: fields("MPC_XY_P", "MPC_XY_VEL_P_ACC", "MPC_XY_VEL_I_ACC", "MPC_XY_VEL_D_ACC") },
    { id: "vertical", title: "holdVertical", help: "positionGainsHelp", fields: fields("MPC_Z_P", "MPC_Z_VEL_P_ACC", "MPC_Z_VEL_I_ACC", "MPC_Z_VEL_D_ACC") },
  ],
};
