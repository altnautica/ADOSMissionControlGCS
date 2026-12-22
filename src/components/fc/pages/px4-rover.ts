/**
 * @module fc/pages/px4-rover
 * @description PX4's rover controllers. A vehicle reports the geometry of its own kind:
 * steered, differential or mecanum.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const SpeedRampVisual = dynamic(() => import("@/components/fc/visuals/SpeedRampVisual").then((m) => m.SpeedRampVisual), { ssr: false });

export const px4RoverPage: FcPageSpec = {
  id: "px4-rover",
  title: "driving",
  help: "drivingHelp",
  visual: SpeedRampVisual,
  search: ["speed limit", "wheel base", "wheel track", "steering"],
  groups: [
    { id: "speed", title: "drivingSpeed", fields: fields("RO_SPEED_LIM", "RO_MAX_THR_SPEED", "RO_SPEED_P", "RO_SPEED_I") },
    { id: "accel", title: "startAndStop", fields: fields("RO_ACCEL_LIM", "RO_DECEL_LIM", "RO_JERK_LIM") },
    { id: "turn", title: "turning", fields: fields("RO_YAW_RATE_LIM", "RO_YAW_P", "RO_YAW_RATE_P", "RO_YAW_RATE_I", "RO_YAW_ACCEL_LIM", "RO_YAW_DECEL_LIM") },
    { id: "steered", title: "steeredRover", match: /^RA_/ },
    { id: "differential", title: "differentialRover", match: /^RD_/ },
    { id: "mecanum", title: "mecanumRover", match: /^RM_/ },
    { id: "more", title: "drivingMore", match: /^RO_/ },
  ],
};
