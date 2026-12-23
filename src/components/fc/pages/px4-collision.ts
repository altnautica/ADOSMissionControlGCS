/**
 * @module fc/pages/px4-collision
 * @description Stopping short of an obstacle while the pilot flies by stick in
 * Position mode.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { labelled } from "./fields";

const ObstacleRadarVisual = dynamic(() => import("@/components/fc/visuals/RadarVisual").then((m) => m.ObstacleRadarVisual), { ssr: false });

/** A distance of 0 or below switches it off. */
const on = (v: FcValues) => (v.get("CP_DIST") ?? 0) > 0;

export const px4CollisionPage: FcPageSpec = {
  id: "px4-collision",
  title: "px4Collision",
  help: "px4CollisionHelp",
  visual: ObstacleRadarVisual,
  search: ["obstacle avoidance", "distance sensor", "lidar", "stop"],
  groups: [
    {
      id: "keep", title: "avoidStop", help: "px4CollisionOffHelp",
      fields: [
        ...labelled({ CP_DIST: "keepDistance" }),
        ...labelled({ CP_GUIDE_ANG: "steerAround", CP_GO_NO_DATA: "moveUnseen", CP_DELAY: "sensorDelay" }, { showWhen: on }),
      ],
    },
  ],
};
