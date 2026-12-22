/**
 * @module fc/pages/ap-position
 * @description How firmly the vehicle holds its angle and its place. A VTOL has its own
 * copy for the hover.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { fields } from "./field-labels";

const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

const HOVER: VehicleClass[] = ["copter", "sub"];

/** The same controllers under the multicopter's prefixes and the quadplane's. */
function controllers(id: string, vehicleClasses: VehicleClass[], attitude: string, position: string): FcGroupSpec[] {
  const angle = ["ANG_RLL_P", "ANG_PIT_P", "ANG_YAW_P", "ANGLE_MAX", "INPUT_TC", "ACC_R_MAX", "ACC_P_MAX", "ACC_Y_MAX"];
  const across = ["NE_POS_P", "NE_VEL_P", "NE_VEL_I", "NE_VEL_D", "ANGLE_MAX", "JERK_NE"];
  const up = ["D_POS_P", "D_VEL_P", "D_ACC_P", "D_ACC_I", "D_ACC_D", "JERK_D"];
  const named = (prefix: string, stems: string[]) => fields(...stems.map((stem) => `${prefix}_${stem}`));
  return [
    { id: `${id}-angle`, title: "holdAngle", vehicleClasses, fields: named(attitude, angle) },
    { id: `${id}-across`, title: "holdHorizontal", help: "positionGainsHelp", vehicleClasses, fields: named(position, across) },
    { id: `${id}-up`, title: "holdVertical", help: "positionGainsHelp", vehicleClasses, fields: named(position, up) },
    { id: `${id}-more`, title: "positionMore", vehicleClasses, match: new RegExp(`^${position}_`) },
    { id: `${id}-mix`, title: "attitudeMore", vehicleClasses, match: new RegExp(`^${attitude}_(?!RAT_)`) },
  ];
}

export const positionPage: FcPageSpec = {
  id: "ap-position",
  title: "positionControl",
  help: "positionControlHelp",
  visual: ResponseVisual,
  search: ["psc", "angle p", "altitude hold", "lean angle", "loiter wobble"],
  groups: [...controllers("hover", HOVER, "ATC", "PSC"), ...controllers("vtol", ["plane", "vtol"], "Q_A", "Q_P")],
};
