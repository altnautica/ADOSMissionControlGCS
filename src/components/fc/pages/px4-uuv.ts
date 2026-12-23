/**
 * @module fc/pages/px4-uuv
 * @description How a PX4 submarine holds its attitude, position and depth, and
 * what the sticks do.
 * @license GPL-3.0-only
 */

import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { labelled } from "./fields";

/** One stick gain per axis, named the same in each control mode. */
const sticks = (prefix: string): FcFieldSpec[] =>
  labelled({ [`${prefix}_ROLL`]: "roll", [`${prefix}_PITCH`]: "pitch", [`${prefix}_YAW`]: "yaw", [`${prefix}_THRTL`]: "throttleStick" });

export const px4SubPage: FcPageSpec = {
  id: "px4-uuv",
  title: "px4Sub",
  help: "px4SubHelp",
  search: ["uuv", "submarine", "depth", "attitude gains", "stick"],
  groups: [
    {
      id: "mode", title: "subControl",
      fields: [
        ...labelled({ UUV_INPUT_MODE: "subInput", UUV_STAB_MODE: "subStabilize", UUV_POS_MODE: "subPosition" }),
        { param: "UUV_STICK_MODE", label: "stickMode", valueLabels: { 0: "subSticksLevel", 1: "subSticksTilt" } },
        ...labelled({ UUV_SKIP_CTRL: "subSkipControl" }),
      ],
    },
    {
      id: "attitude", title: "holdAngle",
      fields: labelled({ UUV_ROLL_P: "rollGain", UUV_ROLL_D: "rollDamping", UUV_PITCH_P: "pitchGain", UUV_PITCH_D: "pitchDamping", UUV_YAW_P: "yawGain", UUV_YAW_D: "yawDamping" }),
    },
    {
      id: "position", title: "holdPosition",
      fields: labelled({
        UUV_GAIN_X_P: "forwardP", UUV_GAIN_X_D: "forwardD", UUV_GAIN_Y_P: "sidewaysP", UUV_GAIN_Y_D: "sidewaysD", UUV_GAIN_Z_P: "verticalP", UUV_GAIN_Z_D: "verticalD",
        UUV_PGM_VEL: "stickSpeedGain", UUV_POS_STICK_DB: "stickDeadzone",
      }),
    },
    {
      id: "depth", title: "holdDepth",
      fields: labelled({ UUV_HGT_P: "gainP", UUV_HGT_I: "gainI", UUV_HGT_D: "gainD", UUV_HGT_I_SPD: "depthErrorRate", UUV_HGT_STR: "depthStickStrength", UUV_HGT_MAX_DIFF: "depthLead", UUV_HGT_B_UP: "depthUpButton", UUV_HGT_B_DOWN: "depthDownButton" }),
    },
    { id: "sticks-manual", title: "sticksManual", fields: sticks("UUV_MGM") },
    { id: "sticks-rate", title: "sticksRate", fields: sticks("UUV_RGM") },
    { id: "sticks-attitude", title: "sticksAttitude", fields: sticks("UUV_SGM") },
    { id: "limits", title: "subLimits", help: "subLimitsHelp", fields: labelled({ UUV_THRUST_SAT: "thrustLimit", UUV_TORQUE_SAT: "torqueLimit", UUV_SP_MAX_AGE: "targetAge" }) },
    { id: "direct", title: "subDirect", help: "subDirectHelp", fields: labelled({ UUV_DIRCT_ROLL: "roll", UUV_DIRCT_PITCH: "pitch", UUV_DIRCT_YAW: "yaw", UUV_DIRCT_THRUST: "thrust" }) },
    { id: "more", title: "subMore", match: /^UUV_/ },
  ],
};
