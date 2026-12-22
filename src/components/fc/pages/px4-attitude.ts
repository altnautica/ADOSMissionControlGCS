/**
 * @module fc/pages/px4-attitude
 * @description How firmly a PX4 multicopter holds its angle, and how fast it may turn to
 * reach it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

export const px4AttitudePage: FcPageSpec = {
  id: "px4-attitude",
  title: "attitudeControl",
  help: "attitudeControlHelp",
  visual: ResponseVisual,
  search: ["angle p", "maximum rate", "yaw weight"],
  groups: [
    { id: "hold", title: "holdAngle", fields: fields("MC_ROLL_P", "MC_PITCH_P", "MC_YAW_P", "MC_YAW_WEIGHT") },
    { id: "rates", title: "rateLimits", fields: fields("MC_ROLLRATE_MAX", "MC_PITCHRATE_MAX", "MC_YAWRATE_MAX", "MPC_YAWRAUTO_MAX") },
    { id: "sticks", title: "stickFeel", fields: fields("MC_MAN_TILT_TAU", "MPC_MAN_TILT_MAX", "MPC_MAN_Y_MAX", "MPC_MAN_Y_TAU") },
  ],
};
