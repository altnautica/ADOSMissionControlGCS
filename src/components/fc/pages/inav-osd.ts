/**
 * @module fc/pages/inav-osd
 * @description What iNav's on-screen display shows and when its readings blink.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { OsdFontUpload } from "@/components/fc/osd/OsdFontUpload";
const OsdLayouts = dynamic(() => import("@/components/fc/inav/OsdLayouts").then((m) => m.OsdLayouts), { ssr: false });
const OsdVisual = dynamic(() => import("@/components/fc/visuals/OsdVisual").then((m) => m.OsdVisual), { ssr: false });

const alarm = (name: string, label: string, unit: string, scale?: number, step = 1): FcFieldSpec => ({ param: `osd_${name}`, label, unit, scale, step });

/** Named in counting order; by name "one" and "three" would come before "zero". */
const SWITCHES: FcFieldSpec[] = ["zero", "one", "two", "three"].map((n) => ({ param: `osd_switch_indicator_${n}_channel`, short: `switch_indicator_${n}_channel` }));

export const inavOsdPage: FcPageSpec = {
  id: "inav-osd",
  title: "osd",
  help: "osdHelp",
  visual: OsdVisual,
  actions: OsdFontUpload,
  tools: OsdLayouts,
  search: ["on-screen display", "alarm", "units", "crosshair", "video system", "layout", "elements"],
  groups: [
    {
      id: "display", title: "osdDisplay",
      fields: [
        { param: "osd_video_system", label: "videoSystem" }, { param: "osd_units", label: "units" },
        { param: "osd_stats_energy_unit", label: "energyUnit" }, { param: "osd_main_voltage_decimals", label: "voltageDecimals" },
        { param: "osd_crosshairs_style", label: "crosshairs" }, { param: "osd_ahi_reverse_roll", label: "reverseHorizon" },
        { param: "osd_left_sidebar_scroll", label: "leftSidebar" }, { param: "osd_right_sidebar_scroll", label: "rightSidebar" },
        { param: "osd_sidebar_scroll_arrows", label: "sidebarArrows" },
      ],
    },
    {
      id: "alarms", title: "osdAlarms", help: "osdAlarmsHelp",
      fields: [
        alarm("rssi_alarm", "signalBelow", "%"), alarm("link_quality_alarm", "linkQualityBelow", "%"), alarm("time_alarm", "flightTimeAbove", "min"),
        alarm("alt_alarm", "heightAbove", "m"), alarm("neg_alt_alarm", "depthAbove", "m"), alarm("dist_alarm", "distanceAbove", "m"),
        alarm("current_alarm", "currentAbove", "A"), alarm("gforce_alarm", "gforceAbove", "g", undefined, 0.1),
        alarm("airspeed_alarm_min", "airspeedBelow", "m/s", 0.01), alarm("airspeed_alarm_max", "airspeedAbove", "m/s", 0.01),
      ],
    },
    {
      id: "temperature", title: "osdTemperature",
      fields: [
        alarm("imu_temp_alarm_min", "imuBelow", "°C", 0.1), alarm("imu_temp_alarm_max", "imuAbove", "°C", 0.1),
        alarm("baro_temp_alarm_min", "baroBelow", "°C", 0.1), alarm("baro_temp_alarm_max", "baroAbove", "°C", 0.1),
        alarm("esc_temp_alarm_min", "escBelow", "°C", 0.1), alarm("esc_temp_alarm_max", "escAbove", "°C", 0.1),
      ],
    },
    { id: "adsb", title: "osdTraffic", match: /^osd_adsb_/, strip: /^osd_adsb_/ },
    { id: "hud", title: "osdHud", match: /^osd_(hud|ahi|horizon|camera|sidebar)_/, strip: /^osd_/ },
    { id: "switches", title: "osdSwitches", fields: SWITCHES, match: /^osd_(switch|joystick|pan_servo)_/, strip: /^osd_/ },
    { id: "more", title: "osdMore", match: /^osd_/, strip: /^osd_/ },
  ],
};
