/**
 * @module fc/pages/inav-gps
 * @description iNav's satellite receiver and what the position estimate does without it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { hertz } from "./inav-units";
const GpsVisual = dynamic(() => import("@/components/fc/visuals/GpsVisual").then((m) => m.GpsVisual), { ssr: false });

export const inavGpsPage: FcPageSpec = {
  id: "gps-config",
  title: "gps",
  help: "gpsHelp",
  visual: GpsVisual,
  search: ["satellites", "ublox", "galileo", "glonass", "beidou", "sbas"],
  groups: [
    { id: "receiver", title: "gpsReceiver", fields: [{ param: "gps_provider", label: "gpsProtocol" }, { param: "gps_auto_config", label: "autoConfigure" }, { param: "gps_auto_baud", label: "autoBaud" }, { param: "gps_auto_baud_max_supported", label: "maxBaud" }, hertz("gps_ublox_nav_hz", "updateRate"), { param: "gps_dyn_model", label: "motionModel" }] },
    { id: "constellations", title: "constellations", fields: [{ param: "gps_sbas_mode", label: "correctionService" }, { param: "gps_ublox_use_galileo", label: "galileo" }, { param: "gps_ublox_use_beidou", label: "beidou" }, { param: "gps_ublox_use_glonass", label: "glonass" }] },
    { id: "fix", title: "fixQuality", fields: [{ param: "gps_min_sats", label: "minSatellites" }, { param: "inav_allow_gps_fix_estimation", label: "estimateWithoutFix" }, { param: "inav_allow_dead_reckoning", label: "deadReckoning" }, { param: "inav_reset_home", label: "resetHome" }, { param: "inav_reset_altitude", label: "resetHeight" }] },
    { id: "clock", title: "clock", fields: [{ param: "tz_offset", label: "timeZone", unit: "min", step: 15 }, { param: "tz_automatic_dst", label: "summerTime" }] },
  ],
};
