/**
 * @module fc/pages/bf-pid
 * @description Betaflight's gains for the PID profile picked in the title row.
 * @license GPL-3.0-only
 */

import { createElement } from "react";
import dynamic from "next/dynamic";
import { MoreSettings } from "@/components/fc/msp/MoreSettings";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { BfPidProfile } from "@/components/fc/workbench/ProfilePicker";
import { API_2025_12, API_4_4, apiAtLeast } from "./bf-api";
import { percent } from "./inav-units";
const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

const slider = (param: string, label: string): FcFieldSpec => ({ ...percent(param, label), kind: "slider", showWhen: slidersOn });
const slidersOn = (v: FcValues) => v.get("BF_SIMPLIFIED_PIDS_MODE") !== 0;

const axis = (name: string, title: string): FcGroupSpec => ({
  id: name.toLowerCase(), title,
  fields: [
    { param: `BF_PID_${name}_P`, label: "gainP" },
    { param: `BF_PID_${name}_I`, label: "gainI" },
    { param: `BF_PID_${name}_D`, label: "gainD" },
    // The other D gain: a floor under the first until 2025.12, a ceiling over it since.
    { param: `BF_PID_${name}_D2`, reads: (_, vehicle) => ({ label: apiAtLeast(vehicle, API_2025_12) ? "gainDFast" : "gainDSteady" }) },
    { param: `BF_PID_${name}_F`, label: "gainFf" },
  ],
});

export const bfPidPage: FcPageSpec = {
  id: "bf-pid",
  title: "pidGains",
  help: "pidGainsHelp",
  visual: ResponseVisual,
  actions: BfPidProfile,
  search: ["pid", "gains", "tuning", "feed forward", "feedforward", "sliders", "simplified tuning", "tpa", "anti gravity", "d min", "d max", "iterm relax", "dynamic idle", "angle limit"],
  tools: () => createElement(MoreSettings, { page: "bf-settings", names: ["feedforward_smooth_factor", "feedforward_boost", "vbat_sag_compensation", "thrust_linear", "acro_trainer_angle_limit"] }),
  groups: [
    {
      id: "sliders", title: "tuningSliders", help: "tuningSlidersHelp",
      fields: [
        { param: "BF_SIMPLIFIED_PIDS_MODE", label: "slidersSet" },
        slider("BF_SIMPLIFIED_MASTER", "allGains"), slider("BF_SIMPLIFIED_PI", "trackingGains"), slider("BF_SIMPLIFIED_D", "dampingGains"), slider("BF_SIMPLIFIED_F", "stickResponseGain"),
        { ...slider("BF_SIMPLIFIED_I", "driftGains"), advanced: true }, { ...slider("BF_SIMPLIFIED_D2", "quickMoveDamping"), advanced: true },
        { ...slider("BF_SIMPLIFIED_PITCH_D", "pitchDamping"), advanced: true }, { ...slider("BF_SIMPLIFIED_PITCH_PI", "pitchTracking"), advanced: true },
      ],
    },
    axis("ROLL", "rollAxis"),
    axis("PITCH", "pitchAxis"),
    axis("YAW", "yawAxis"),
    {
      id: "level", title: "selfLevel",
      fields: [{ param: "BF_PID_LEVEL_P", label: "levelStrength" }, { param: "BF_PID_LEVEL_I", label: "horizonStrength" }, { param: "BF_PID_LEVEL_D", label: "horizonPoint" }, { param: "BF_ANGLE_LIMIT", label: "maxLean", unit: "°", step: 1 }],
    },
    {
      id: "iterm", title: "itermControl",
      fields: [
        { param: "BF_ITERM_RELAX", label: "itermRelax" }, { param: "BF_ITERM_RELAX_TYPE", label: "relaxFollows", advanced: true },
        { param: "BF_ITERM_RELAX_CUTOFF", label: "relaxCutoff", unit: "Hz", step: 1 },
        // Thousandths up to 4.3, tenths since.
        { param: "BF_ANTI_GRAVITY_GAIN", label: "antigravity", reads: (_, vehicle) => (apiAtLeast(vehicle, API_4_4) ? { scale: 0.1, step: 0.1 } : { scale: 0.001, step: 0.1 }) },
      ],
    },
    { id: "d-boost", title: "dBoost", help: "bfDBoostHelp", fields: [{ param: "BF_PID_D2_GAIN", label: "boostStrengthGain" }, { param: "BF_PID_D2_ADVANCE", label: "boostAdvance" }] },
    {
      id: "throttle", title: "throttle",
      fields: [
        percent("BF_TPA_RATE", "tpaRate"), { param: "BF_TPA_BREAKPOINT", label: "tpaBreakpoint", unit: "µs", step: 10 }, { param: "BF_TPA_MODE", label: "tpaGains", advanced: true },
        { param: "BF_THROTTLE_BOOST", label: "throttleBoost" },
        { param: "BF_DYN_IDLE_MIN_RPM", label: "dynamicIdle", scale: 100, step: 100, unit: "rpm" },
      ],
    },
  ],
};
