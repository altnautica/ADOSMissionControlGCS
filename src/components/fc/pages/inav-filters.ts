/**
 * @module fc/pages/inav-filters
 * @description iNav's gyro and D-term filters.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavControlProfile } from "@/components/fc/workbench/ProfilePicker";
import { hertz } from "./inav-units";
const FilterVisual = dynamic(() => import("@/components/fc/visuals/FilterVisual").then((m) => m.FilterVisual), { ssr: false });

export const inavFiltersPage: FcPageSpec = {
  id: "inav-filters",
  title: "filters",
  help: "filtersHelp",
  visual: FilterVisual,
  actions: INavControlProfile,
  search: ["gyro", "notch", "low pass", "vibration", "dterm", "rpm filter"],
  groups: [
    { id: "gyro", title: "gyroLowPass", fields: [hertz("gyro_main_lpf_hz", "mainCutoff"), hertz("gyro_anti_aliasing_lpf_hz", "antiAliasing"), { param: "gyro_filter_mode", label: "filterMode" }] },
    {
      id: "gyro-dynamic", title: "gyroDynamicLowPass", showWhen: (v) => v.get("gyro_filter_mode") === 2,
      fields: [hertz("gyro_dyn_lpf_min_hz", "lowestCutoff"), hertz("gyro_dyn_lpf_max_hz", "highestCutoff"), { param: "gyro_dyn_lpf_curve_expo", label: "throttleCurve" }],
    },
    { id: "gyro-adaptive", title: "gyroAdaptive", showWhen: (v) => v.get("gyro_filter_mode") === 3, match: /^gyro_adaptive_filter_/, strip: /^gyro_adaptive_filter_/ },
    {
      id: "dynamic-notch", title: "dynamicNotch", help: "dynamicNotchHelp",
      fields: [
        { param: "dynamic_gyro_notch_enabled", label: "enabled" },
        { param: "dynamic_gyro_notch_mode", label: "notchMode" },
        hertz("dynamic_gyro_notch_min_hz", "lowestFrequency"),
        { param: "dynamic_gyro_notch_q", label: "notchQ" },
        { param: "dynamic_gyro_notch_3d_q", label: "notch3dQ" },
      ],
    },
    {
      id: "rpm", title: "rpmFilter", help: "rpmFilterHelp",
      fields: [{ param: "rpm_gyro_filter_enabled", label: "enabled" }, { param: "rpm_gyro_harmonics", label: "harmonics" }, hertz("rpm_gyro_min_hz", "lowestFrequency"), { param: "rpm_gyro_q", label: "notchQ" }],
    },
    { id: "dterm", title: "dtermFilter", fields: [hertz("dterm_lpf_hz", "mainCutoff"), { param: "dterm_lpf_type", label: "filterType" }, hertz("yaw_lpf_hz", "yawCutoff")] },
    { id: "kalman", title: "setpointFilter", fields: [{ param: "setpoint_kalman_enabled", label: "enabled" }, { param: "setpoint_kalman_q", label: "notchQ" }] },
    { id: "smith", title: "smithPredictor", match: /^smith_predictor_/, strip: /^smith_predictor_/ },
    { id: "lulu", title: "luluFilter", match: /^gyro_lulu_/, strip: /^gyro_lulu_/ },
  ],
};
