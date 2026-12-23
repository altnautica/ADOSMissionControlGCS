/**
 * @module fc/pages/ap-heli
 * @description A traditional helicopter: how the blades are moved, how the rotor speed is
 * held, and what happens when the engine stops.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });

export const heliPage: FcPageSpec = {
  id: "ap-heli",
  title: "helicopter",
  help: "helicopterHelp",
  visual: AirframeVisual,
  search: ["swashplate", "collective", "governor", "autorotation", "rsc", "tail rotor"],
  groups: [
    { id: "swash", title: "swashplate", help: "swashplateHelp", fields: fields("H_SW_TYPE", "H_SW_COL_DIR", "H_SW_LIN_SVO", "H_CYC_MAX", "H_SW_PHANG", "H_SV_MAN") },
    { id: "collective", title: "collective", fields: fields("H_COL_MIN", "H_COL_MAX", "H_COL_ANG_MIN", "H_COL_ANG_MAX", "H_COL_ZERO_THRST", "H_COL_LAND_MIN") },
    { id: "rotor", title: "rotorSpeed", help: "rotorSpeedHelp", fields: [
      ...fields("H_RSC_MODE", "H_RSC_SETPOINT", "H_RSC_RAMP_TIME", "H_RSC_RUNUP_TIME", "H_RSC_CRITICAL", "H_RSC_IDLE"),
      { param: "H_RSC_SLEWRATE", unit: "%/s" },
      ...fields("H_RSC_CLDWN_TIME"),
    ] },
    { id: "curve", title: "throttleCurve", fields: [0, 25, 50, 75, 100].map((at) => ({ param: `H_RSC_THRCRV_${at}`, label: `collective${at}` })) },
    { id: "governor", title: "governor", fields: fields("H_RSC_GOV_RPM", "H_RSC_GOV_DROOP", "H_RSC_GOV_RANGE", "H_RSC_GOV_COMP", "H_RSC_GOV_TORQUE", "H_RSC_GOV_FF") },
    { id: "tail", title: "tailRotor", fields: fields("H_TAIL_TYPE", "H_TAIL_SPEED", "H_COL2YAW", "H_YAW_TRIM") },
    { id: "autorotation", title: "autorotation", fields: fields("AROT_ENABLE", "AROT_HS_SET_PT", "AROT_FWD_SP_TARG", "AROT_XY_ACC_MAX", "H_RSC_AROT_ENBL", "H_RSC_AROT_IDLE", "H_RSC_AROT_RAMP", "H_RSC_AROT_RUNUP") },
    { id: "stabilize", title: "stabilizeCollective", match: /^IM_/ },
    { id: "more", title: "moreHelicopter", match: /^(H_|AROT_)/ },
  ],
};
