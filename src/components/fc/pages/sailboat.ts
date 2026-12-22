/**
 * @module fc/pages/sailboat
 * @description Sails on a boat: how far they are let out, how it tacks, and the wind
 * sensor it steers by.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const WindRadarVisual = dynamic(() => import("@/components/fc/visuals/RadarVisual").then((m) => m.WindRadarVisual), { ssr: false });

export const sailboatPage: FcPageSpec = {
  id: "sailboat",
  title: "sailboat",
  help: "sailboatHelp",
  visual: WindRadarVisual,
  search: ["sail", "wind vane", "tack", "heel"],
  groups: [
    { id: "sail", title: "sail", fields: fields("SAIL_ENABLE", "SAIL_ANGLE_MIN", "SAIL_ANGLE_MAX", "SAIL_ANGLE_IDEAL", "SAIL_HEEL_MAX") },
    { id: "course", title: "sailingCourse", fields: fields("SAIL_NO_GO_ANGLE", "SAIL_WNDSPD_MIN", "SAIL_XTRACK_MAX", "SAIL_LOIT_RADIUS") },
    { id: "vane", title: "windVane", fields: fields("WNDVN_TYPE"), match: /^WNDVN_(DIR|CAL)/ },
    { id: "speed", title: "windSpeedSensor", fields: fields("WNDVN_SPEED_TYPE"), match: /^WNDVN_(SPEED|TEMP|TRUE)/ },
  ],
};
