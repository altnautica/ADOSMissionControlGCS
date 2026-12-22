/**
 * @module fc/pages/bf-gps
 * @description Betaflight's satellite receiver and its GPS rescue.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
const GpsVisual = dynamic(() => import("@/components/fc/visuals/GpsVisual").then((m) => m.GpsVisual), { ssr: false });

export const bfGpsPage: FcPageSpec = {
  id: "gps-config",
  title: "gps",
  help: "bfGpsHelp",
  visual: GpsVisual,
  search: ["satellites", "gps rescue", "return to home", "galileo", "sbas"],
  groups: [
    {
      id: "receiver", title: "gpsReceiver",
      fields: [
        { param: "BF_GPS_PROVIDER", label: "gpsProtocol" }, { param: "BF_GPS_SBAS_MODE", label: "correctionService" },
        { param: "BF_GPS_AUTO_CONFIG", label: "autoConfigure" }, { param: "BF_GPS_AUTO_BAUD", label: "autoBaud" },
        { param: "BF_GPS_USE_GALILEO", label: "galileo" }, { param: "BF_GPS_HOME_POINT_ONCE", label: "homeOnce" },
      ],
    },
    {
      id: "rescue", title: "gpsRescue", help: "gpsRescueHelp",
      fields: [
        { param: "BF_GPS_RESCUE_ALTITUDE_MODE", label: "returnHeightMode" },
        { param: "BF_GPS_RESCUE_INITIAL_ALT", label: "returnHeight", unit: "m", step: 1 },
        { param: "BF_GPS_RESCUE_GROUND_SPEED", label: "returnSpeed", scale: 0.01, step: 0.1, unit: "m/s" },
        { param: "BF_GPS_RESCUE_ANGLE", label: "maxLean", unit: "°", step: 1 },
        { param: "BF_GPS_RESCUE_ASCEND_RATE", label: "climbSpeed", scale: 0.01, step: 0.1, unit: "m/s" },
        { param: "BF_GPS_RESCUE_DESCEND_RATE", label: "descendSpeed", scale: 0.01, step: 0.1, unit: "m/s" },
        { param: "BF_GPS_RESCUE_DESCENT_DIST", label: "descendFrom", unit: "m", step: 10 },
      ],
    },
    {
      id: "throttle", title: "rescueThrottle",
      fields: [
        { param: "BF_GPS_RESCUE_THROTTLE_MIN", label: "minThrottle", unit: "µs", step: 10 },
        { param: "BF_GPS_RESCUE_THROTTLE_HOVER", label: "hoverThrottle", unit: "µs", step: 10 },
        { param: "BF_GPS_RESCUE_THROTTLE_MAX", label: "maxThrottle", unit: "µs", step: 10 },
      ],
    },
    {
      id: "safety", title: "rescueSafety",
      fields: [{ param: "BF_GPS_RESCUE_SANITY_CHECKS", label: "sanityChecks" }, { param: "BF_GPS_RESCUE_MIN_SATS", label: "minSatellites" }, { param: "BF_GPS_RESCUE_ALLOW_ARMING_NO_FIX", label: "armWithoutFix" }],
    },
  ],
};
