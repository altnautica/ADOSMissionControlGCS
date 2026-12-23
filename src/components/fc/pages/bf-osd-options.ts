/**
 * @module fc/pages/bf-osd-options
 * @description What Betaflight's on-screen display says rather than where: units,
 * alarms, timers, warnings and the statistics after a flight. The elements are
 * placed on the page before it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
const OsdSwitches = dynamic(() => import("@/components/fc/betaflight/OsdSwitches").then((m) => m.OsdSwitches), { ssr: false });

/** The British units keep heights in metres. */
const IMPERIAL = 0;
const drawnBelow = () => false;
const alarm = (name: string, label: string, unit: string, step = 1): FcFieldSpec => ({ param: `BF_OSD_${name}_ALARM`, label, unit, step });
const timer = (n: 1 | 2): FcGroupSpec => ({
  id: `timer${n}`, title: `osdTimer${n}`,
  fields: [
    { param: `BF_OSD_TIMER${n}_SOURCE`, label: "timerCounts" },
    { param: `BF_OSD_TIMER${n}_PRECISION`, label: "timerPrecision" },
    { param: `BF_OSD_TIMER${n}_ALARM`, label: "timerAlarm", unit: "min", step: 1 },
  ],
});

export const bfOsdOptionsPage: FcPageSpec = {
  id: "bf-osd-options",
  title: "osdOptions",
  help: "osdOptionsHelp",
  tools: OsdSwitches,
  search: ["on-screen display", "alarm", "warnings", "statistics", "timer", "units", "metric", "imperial", "osd profile"],
  groups: [
    {
      id: "display", title: "osdDisplay",
      fields: [
        { param: "BF_OSD_UNITS", label: "units" },
        { param: "BF_OSD_PROFILE", label: "osdActiveProfile" },
        { param: "BF_OSD_STICK_OVERLAY", label: "stickOverlay", advanced: true, showWhen: (v) => v.get("BF_OSD_STICK_OVERLAY") !== 0 },
        { param: "BF_OSD_CAMERA_FRAME_WIDTH", label: "cameraFrameWidth", unit: "columns", advanced: true },
        { param: "BF_OSD_CAMERA_FRAME_HEIGHT", label: "cameraFrameHeight", unit: "rows", advanced: true },
      ],
    },
    {
      id: "alarms", title: "osdAlarms", help: "osdAlarmsHelp",
      fields: [
        alarm("RSSI", "signalBelow", "%"), alarm("LINK_QUALITY", "linkQualityBelow", "%"), alarm("RSSI_DBM", "signalPowerBelow", "dBm"),
        alarm("CAPACITY", "capacityAbove", "mAh", 50),
        { ...alarm("ALTITUDE", "heightAbove", "m"), reads: (v) => ({ unit: v.get("BF_OSD_UNITS") === IMPERIAL ? "ft" : "m" }) },
      ],
    },
    timer(1),
    timer(2),
    // One bit each, switched in the cards below.
    { id: "masks", title: "osdWarnings", fields: [{ param: "BF_OSD_WARNINGS", label: "osdWarnings", showWhen: drawnBelow }, { param: "BF_OSD_STATS", label: "osdStatistics", showWhen: drawnBelow }] },
  ],
};
