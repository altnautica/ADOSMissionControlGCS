/**
 * @module fc/pages/px4-vtol
 * @description PX4's transitions between hover and wing, and when it gives up on the wing.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const TransitionVisual = dynamic(() => import("@/components/fc/visuals/TransitionVisual").then((m) => m.TransitionVisual), { ssr: false });

/** VT_TYPE. */
const TILTROTOR = 1;
const STANDARD = 2;

export const px4VtolPage: FcPageSpec = {
  id: "px4-vtol",
  title: "vtolTransition",
  help: "vtolHelp",
  visual: TransitionVisual,
  search: ["transition", "quadchute", "tiltrotor", "pusher"],
  groups: [
    { id: "type", title: "vtolBehaviour", fields: [{ param: "VT_TYPE", label: "vtolType" }, ...fields("VT_ELEV_MC_LOCK", "VT_PITCH_MIN", "VT_LND_PITCH_MIN")] },
    { id: "front", title: "toWing", fields: fields("VT_ARSP_BLEND", "VT_ARSP_TRANS", "VT_F_TRANS_THR", "VT_F_TRANS_DUR", "VT_TRANS_MIN_TM", "VT_F_TR_OL_TM", "VT_TRANS_TIMEOUT") },
    { id: "back", title: "toHover", fields: fields("VT_B_TRANS_DUR", "VT_B_TRANS_RAMP", "VT_B_DEC_MSS", "VT_B_DEC_I") },
    { id: "quadchute", title: "quadchute", help: "quadchuteHelp", match: /^VT_(FW_(QC|MIN_ALT)|QC_)/ },
    {
      id: "tilt", title: "tiltingRotors", showWhen: (v) => v.get("VT_TYPE") === TILTROTOR,
      fields: fields("VT_TILT_MC", "VT_TILT_TRANS", "VT_TILT_FW", "VT_TRANS_P2_DUR", "VT_BT_TILT_DUR"),
    },
    {
      id: "pusher", title: "forwardThrustHover", showWhen: (v) => v.get("VT_TYPE") === STANDARD,
      fields: fields("VT_FWD_THRUST_EN", "VT_FWD_THRUST_SC", "VT_PSHER_SLEW"),
    },
    { id: "differential", title: "differentialThrust", match: /^VT_FW_DIFTHR_/ },
  ],
};
