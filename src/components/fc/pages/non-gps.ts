/**
 * @module fc/pages/non-gps
 * @description Sensors that hold position without satellites: a tracking camera, beacons,
 * optical flow, a rangefinder, wheel encoders.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const EkfVisual = dynamic(() => import("@/components/fc/visuals/EkfVisual").then((m) => m.EkfVisual), { ssr: false });

export const nonGpsPage: FcPageSpec = {
  id: "ap-nongps",
  title: "nonGps",
  help: "nonGpsHelp",
  visual: EkfVisual,
  search: ["visual odometry", "vio", "beacon", "indoor", "optical flow", "wheel encoder"],
  groups: [
    { id: "camera", title: "trackingCamera", help: "trackingCameraHelp", fields: fields("VISO_TYPE", "VISO_ORIENT", "VISO_DELAY_MS", "VISO_SCALE", "VISO_QUAL_MIN"), match: /^(VISO_|EK3_VIS_)/ },
    { id: "beacon", title: "beacons", vehicleClasses: ["copter", "rover"], fields: fields("BCN_TYPE", "BCN_LATITUDE", "BCN_LONGITUDE", "BCN_ALT", "BCN_ORIENT_YAW"), match: /^EK3_BCN_/ },
    { id: "flow", title: "opticalFlow", match: /^EK3_FLOW_/ },
    { id: "range", title: "heightFromRangefinder", help: "heightFromRangefinderHelp", match: /^EK3_(RNG_|TERR_)/ },
    { id: "wheels", title: "wheelEncoders", vehicleClasses: ["rover"], fields: fields("WENC_TYPE"), match: /^(WENC_|EK3_WENC_)/ },
    { id: "noaid", title: "withoutAnyAid", fields: fields("EK3_NOAID_M_NSE", "EK3_OGN_HGT_MASK", "AHRS_ORIG_LAT", "AHRS_ORIG_LON", "AHRS_ORIG_ALT") },
  ],
};
