/**
 * @module fc/pages/inav-mc-braking
 * @description How an iNav copter brakes when the sticks are let go: lean harder
 * while fast, then settle into position hold.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { COPTERS, degrees, millis, percent, speed } from "./inav-units";
const BrakingVisual = dynamic(() => import("@/components/fc/visuals/CurveVisual").then((m) => m.BrakingVisual), { ssr: false });

export const inavMcBrakingPage: FcPageSpec = {
  id: "inav-mc-braking",
  title: "braking",
  help: "brakingHelp",
  visual: BrakingVisual,
  search: ["brake", "stop", "position hold", "boost"],
  groups: [
    {
      id: "braking", title: "braking", vehicleClasses: COPTERS,
      fields: [
        speed("nav_mc_braking_speed_threshold", "brakeAbove"),
        speed("nav_mc_braking_disengage_speed", "brakeBelow"),
        millis("nav_mc_braking_timeout", "timeLimit"),
      ],
    },
    {
      id: "plain", title: "stopWithoutBraking", help: "stopWithoutBrakingHelp", vehicleClasses: COPTERS,
      fields: [{ param: "nav_mc_pos_deceleration_time", label: "stopWithin", scale: 0.01, step: 0.1, unit: "s" }],
    },
    {
      id: "boost", title: "brakeBoost", help: "brakeBoostHelp", vehicleClasses: COPTERS,
      fields: [
        speed("nav_mc_braking_boost_speed_threshold", "boostAbove"),
        speed("nav_mc_braking_boost_disengage_speed", "boostBelow"),
        percent("nav_mc_braking_boost_factor", "boostStrength"),
        millis("nav_mc_braking_boost_timeout", "timeLimit"),
        degrees("nav_mc_braking_bank_angle", "boostLean"),
        degrees("nav_mc_bank_angle", "maxLean"),
      ],
    },
  ],
};
