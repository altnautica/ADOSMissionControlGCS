/**
 * @module fc/pages/ap-proximity
 * @description The sensors that look around the vehicle, and what it does about an
 * obstacle: stop short of it, or find a way past.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { field, fields } from "./field-labels";

const ObstacleRadarVisual = dynamic(() => import("@/components/fc/visuals/RadarVisual").then((m) => m.ObstacleRadarVisual), { ssr: false });

const SENSOR = ["TYPE", "ORIENT", "YAW_CORR", "MIN", "MAX", "ADDR"];
const fitted = (n: number) => (v: FcValues) => (v.get(`PRX${n}_TYPE`) ?? 0) !== 0;

export const proximityPage: FcPageSpec = {
  id: "ap-proximity",
  title: "proximity",
  help: "proximityHelp",
  visual: ObstacleRadarVisual,
  search: ["obstacle avoidance", "lidar", "bendy ruler", "dijkstra"],
  groups: [
    { id: "sensor", title: "proximitySensor", fields: SENSOR.map((stem) => ({ param: `PRX1_${stem}` })) },
    { id: "stop", title: "avoidStop", help: "avoidStopHelp", fields: fields("AVOID_ENABLE", "AVOID_BEHAVE", "AVOID_MARGIN") },
    { id: "stop-more", title: "avoidMore", match: /^AVOID_/ },
    {
      id: "path", title: "pathPlanning", help: "pathPlanningHelp", match: /^OA_/,
      fields: [...fields("OA_TYPE", "OA_BR_LOOKAHEAD", "OA_MARGIN_MAX", "OA_BR_CONT_ANGLE", "OA_BR_CONT_RATIO", "OA_OPTIONS"), field("OA_BR_TYPE", { vehicleClasses: ["copter"] })],
    },
    { id: "ignored", title: "ignoredSectors", help: "ignoredSectorsHelp", showWhen: fitted(1), match: /^PRX1_IGN_/ },
    { id: "second", title: "proximitySensor2", fields: SENSOR.map((stem) => ({ param: `PRX2_${stem}`, ...(stem === "TYPE" ? {} : { showWhen: fitted(2) }) })) },
    { id: "all", title: "proximityAll", match: /^PRX_/ },
  ],
};
