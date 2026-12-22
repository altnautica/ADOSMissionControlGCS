/**
 * @module fc/pages/inav-pid
 * @description iNav's stabilisation gains, for the control profile picked in the
 * title row. Copters and planes have their own set.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavControlProfile } from "@/components/fc/workbench/ProfilePicker";
import { COPTERS, PLANES, hertz, percent } from "./inav-units";
const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

const AXES = [["roll", "rollAxis"], ["pitch", "pitchAxis"], ["yaw", "yawAxis"]] as const;

const copterAxes = AXES.map(([axis, title]): FcGroupSpec => ({
  id: `mc-${axis}`, title, vehicleClasses: COPTERS,
  fields: [
    { param: `mc_p_${axis}`, label: "gainP" },
    { param: `mc_i_${axis}`, label: "gainI" },
    { param: `mc_d_${axis}`, label: "gainD" },
    { param: `mc_cd_${axis}`, label: "gainCd" },
  ],
}));
const planeAxes = AXES.map(([axis, title]): FcGroupSpec => ({
  id: `fw-${axis}`, title, vehicleClasses: PLANES,
  fields: [
    { param: `fw_p_${axis}`, label: "gainP" },
    { param: `fw_i_${axis}`, label: "gainI" },
    { param: `fw_d_${axis}`, label: "gainD" },
    { param: `fw_ff_${axis}`, label: "gainFf" },
  ],
}));
const level = (prefix: string): FcFieldSpec[] => [
  { param: `${prefix}_p_level`, label: "levelStrength" },
  { param: `${prefix}_i_level`, label: "levelFilter", unit: "Hz" },
  { param: `${prefix}_d_level`, label: "horizonPoint" },
];

export const inavPidPage: FcPageSpec = {
  id: "inav-pid",
  title: "pidGains",
  help: "pidGainsHelp",
  visual: ResponseVisual,
  actions: INavControlProfile,
  search: ["pid", "gains", "tuning", "feed forward", "iterm"],
  groups: [
    ...copterAxes,
    { id: "mc-level", title: "selfLevel", vehicleClasses: COPTERS, fields: level("mc") },
    {
      id: "mc-iterm", title: "itermControl", vehicleClasses: COPTERS,
      fields: [
        { param: "mc_iterm_relax", label: "itermRelax" },
        hertz("mc_iterm_relax_cutoff", "relaxCutoff"),
        percent("iterm_windup", "windupLimit"),
        { param: "antigravity_gain", label: "antigravity" },
      ],
    },
    { id: "mc-dboost", title: "dBoost", vehicleClasses: COPTERS, match: /^d_boost_/, strip: /^d_boost_/ },
    ...planeAxes,
    { id: "fw-level", title: "selfLevel", vehicleClasses: PLANES, fields: [...level("fw"), { param: "fw_level_pitch_trim", label: "levelTrim", unit: "°", step: 0.1 }] },
    { id: "fw-iterm", title: "itermControl", vehicleClasses: PLANES, match: /^fw_(iterm_lock|yaw_iterm)_/, strip: /^fw_/ },
    { id: "fw-autotune", title: "autotune", vehicleClasses: PLANES, match: /^fw_autotune_/, strip: /^fw_autotune_/ },
    { id: "more", title: "moreTuning", fields: [{ param: "pid_type", label: "controllerType" }, percent("pid_iterm_limit_percent", "itermLimit"), { param: "heading_hold_rate_limit", label: "headingHoldRate", unit: "°/s" }] },
  ],
};
