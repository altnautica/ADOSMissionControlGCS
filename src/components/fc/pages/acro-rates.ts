/**
 * @module fc/pages/acro-rates
 * @description How fast the vehicle turns at full stick when it flies by rate, and how
 * soft the middle of the stick feels.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const RateCurveVisual = dynamic(() => import("@/components/fc/visuals/RateCurveVisual").then((m) => m.RateCurveVisual), { ssr: false });

export const acroRatesPage: FcPageSpec = {
  id: "rate-profiles",
  title: "acroRates",
  help: "acroRatesHelp",
  visual: RateCurveVisual,
  search: ["acro", "expo", "turn rate", "stick feel"],
  groups: [
    { id: "copter", title: "rollAndPitch", firmware: ["ardupilot"], vehicleClasses: ["copter"], fields: fields("ACRO_RP_RATE", "ACRO_RP_EXPO", "ACRO_RP_RATE_TC") },
    { id: "copter-yaw", title: "yaw", firmware: ["ardupilot"], vehicleClasses: ["copter"], fields: fields("ACRO_Y_RATE", "ACRO_Y_EXPO", "ACRO_Y_RATE_TC") },
    { id: "plane", title: "acroWing", firmware: ["ardupilot"], vehicleClasses: ["plane", "vtol"], fields: fields("ACRO_ROLL_RATE", "ACRO_PITCH_RATE", "ACRO_YAW_RATE", "ACRO_LOCKING") },
    { id: "hover", title: "acroHover", firmware: ["ardupilot"], vehicleClasses: ["plane", "vtol"], fields: fields("Q_ACRO_RLL_RATE", "Q_ACRO_PIT_RATE", "Q_ACRO_YAW_RATE") },
    { id: "sub", title: "rollPitchYaw", firmware: ["ardupilot"], vehicleClasses: ["sub"], fields: fields("ACRO_RP_P", "ACRO_YAW_P", "ACRO_EXPO") },
    { id: "help", title: "acroTrainer", help: "acroTrainerHelp", firmware: ["ardupilot"], vehicleClasses: ["copter", "sub"], match: /^ACRO_/ },

    { id: "px4", title: "rollAndPitch", firmware: ["px4"], vehicleClasses: ["copter", "vtol"], fields: fields("MC_ACRO_R_MAX", "MC_ACRO_P_MAX", "MC_ACRO_EXPO", "MC_ACRO_SUPEXPO") },
    { id: "px4-yaw", title: "yaw", firmware: ["px4"], vehicleClasses: ["copter", "vtol"], fields: fields("MC_ACRO_Y_MAX", "MC_ACRO_EXPO_Y", "MC_ACRO_SUPEXPOY") },
    { id: "px4-wing", title: "acroWing", firmware: ["px4"], vehicleClasses: ["plane", "vtol"], fields: fields("FW_ACRO_X_MAX", "FW_ACRO_Y_MAX", "FW_ACRO_Z_MAX", "FW_ACRO_YAW_EN") },
  ],
};
