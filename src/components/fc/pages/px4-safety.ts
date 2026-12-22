/**
 * @module fc/pages/px4-safety
 * @description PX4's failure detector, which stops the motors of a craft that tipped
 * over, and the way it flies home and lands.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const ReturnVisual = dynamic(() => import("@/components/fc/visuals/ReturnVisual").then((m) => m.ReturnVisual), { ssr: false });

export const px4SafetyPage: FcPageSpec = {
  id: "px4-safety",
  title: "px4Safety",
  help: "px4SafetyHelp",
  visual: ReturnVisual,
  search: ["rtl", "return to launch", "landing speed", "flip", "failure detector"],
  groups: [
    { id: "return", title: "returnHome", fields: fields("RTL_TYPE", "RTL_RETURN_ALT", "RTL_CONE_ANG", "RTL_MIN_DIST", "RTL_DESCEND_ALT", "RTL_LAND_DELAY") },
    {
      id: "landing", title: "landing", help: "landingStepsHelp", vehicleClasses: ["copter", "vtol"],
      fields: fields("MPC_Z_V_AUTO_DN", "MPC_LAND_ALT1", "MPC_LAND_ALT2", "MPC_LAND_SPEED", "MPC_LAND_ALT3", "MPC_LAND_CRWL"),
    },
    { id: "return-more", title: "returnMore", match: /^RTL_/ },
    { id: "attitude", title: "tipOver", help: "tipOverHelp", fields: fields("FD_FAIL_R", "FD_FAIL_R_TTRI", "FD_FAIL_P", "FD_FAIL_P_TTRI") },
    { id: "motors", title: "motorFailure", match: /^FD_/ },
  ],
};
