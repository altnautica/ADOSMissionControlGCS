/**
 * @module fc/pages/px4-estimator
 * @description PX4's position estimate: which sensors it uses, what it demands of the
 * satellites first, and how far it trusts each reading.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const EkfVisual = dynamic(() => import("@/components/fc/visuals/EkfVisual").then((m) => m.EkfVisual), { ssr: false });

export const px4EstimatorPage: FcPageSpec = {
  id: "px4-estimator",
  title: "ekf",
  help: "ekfHelp",
  visual: EkfVisual,
  search: ["ekf2", "estimator", "vision", "optical flow", "height source", "gps check"],
  groups: [
    { id: "aiding", title: "estimatorSources", help: "estimatorSourcesHelp", fields: fields("EKF2_HGT_REF", "EKF2_GPS_CTRL", "EKF2_BARO_CTRL", "EKF2_MAG_TYPE", "EKF2_EV_CTRL", "EKF2_OF_CTRL", "EKF2_DRAG_CTRL", "EKF2_AGP_CTRL", "EKF2_IMU_CTRL") },
    { id: "gps", title: "satelliteChecks", help: "satelliteChecksHelp", fields: fields("EKF2_GPS_CHECK"), match: /^EKF2_REQ_/ },
    { id: "vision", title: "trackingCamera", help: "trackingCameraHelp", match: /^EKF2_EV/ },
    { id: "flow", title: "opticalFlow", match: /^EKF2_OF_/ },
    { id: "compass", title: "compass", match: /^EKF2_(MAG_|DECL_|SYNT_)/ },
    { id: "wind", title: "windEstimate", match: /^EKF2_(WIND|DRAG|BCOEF|MCOEF|BETA|FUSE_BETA|EAS|ARSP|ASP|TAS)/ },
    { id: "delays", title: "sensorDelays", help: "sensorDelaysHelp", match: /^EKF2_\w+_DELAY$|^EKF2_DELAY_/ },
    { id: "trust", title: "sensorTrust", help: "sensorTrustHelp", match: /^EKF2_\w*(NOISE|GATE)\w*$/ },
    { id: "bias", title: "biasLimits", match: /^EKF2_(ABL|ABIAS|GBIAS|ANGERR|TAU|IMU)_/ },
    { id: "more", title: "moreEstimator", match: /^EKF2_(?!RNG_|MIN_RNG|GPS_POS_)/ },
  ],
};
