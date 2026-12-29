/**
 * @module fc/pages/ekf
 * @description ArduPilot's position estimate: what it trusts for each axis, in up to three
 * sets the pilot can switch between.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered } from "./fields";

const EkfVisual = dynamic(() => import("@/components/fc/visuals/EkfVisual").then((m) => m.EkfVisual), { ssr: false });

const AXES = [
  { col: "POSXY", label: "position" }, { col: "VELXY", label: "speed" }, { col: "POSZ", label: "height" },
  { col: "VELZ", label: "climbRate" }, { col: "YAW", label: "heading" },
];

export const ekfPage: FcPageSpec = {
  id: "ekf3",
  title: "ekf",
  help: "ekfHelp",
  visual: EkfVisual,
  search: ["estimator", "source set", "ekf3", "kalman", "yaw source"],
  groups: [
    { id: "general", title: "estimator", fields: fields("AHRS_EKF_TYPE", "EK3_ENABLE", "EK3_PRIMARY", "EK3_IMU_MASK", "EK3_SRC_OPTIONS", "EK3_GPS_CHECK", "EK3_CHECK_SCALE", "EK3_MAG_CAL") },
    { id: "noise", title: "sensorTrust", help: "sensorTrustHelp", fields: fields("EK3_POSNE_M_NSE", "EK3_VELNE_M_NSE", "EK3_ALT_M_NSE", "EK3_VELD_M_NSE", "EK3_MAG_M_NSE", "EK3_YAW_M_NSE") },
    { id: "lanes", title: "estimatorLanes", help: "estimatorLanesHelp", fields: fields("EK3_AFFINITY", "EK3_ERR_THRESH", "EK3_GSF_RUN_MASK", "EK3_GSF_USE_MASK", "EK3_GSF_RST_MAX") },
    {
      id: "sources", title: "sourceSets", help: "sourceSetsHelp",
      fields: numbered(1, 3, (n) => AXES.map(({ col }) => `EK3_SRC${n}_${col}`)),
      table: { parse: /^EK3_SRC(?<row>\d)_(?<col>\w+)$/, row: "sourceSetN", columns: AXES, wide: true },
    },
  ],
};
