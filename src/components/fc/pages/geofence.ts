/**
 * @module fc/pages/geofence
 * @description The boundary around the flight area and what happens when the vehicle
 * reaches it. PX4 has a radius and a height; ArduPilot adds a floor and
 * drawn zones.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { field, fields } from "./field-labels";
import { ordered } from "./ordered";

const FenceVisual = dynamic(() => import("@/components/fc/visuals/FenceVisual").then((m) => m.FenceVisual), { ssr: false });
const FenceTools = dynamic(() => import("@/components/fc/safety/FenceTools").then((m) => m.FenceTools), { ssr: false });

const NOT_ROVERS: VehicleClass[] = ["copter", "plane", "vtol", "sub"];

/** FENCE_TYPE bits. */
const CEILING = 0;
const CIRCLE = 1;
const FLOOR = 3;
const has = (bit: number) => (v: FcValues) => ((v.get("FENCE_TYPE") ?? 0) & (1 << bit)) !== 0;
const heights = ordered([{ below: "FENCE_ALT_MIN", above: "FENCE_ALT_MAX", strict: true, says: "fenceFloorBelowCeiling" }]);

export const geofencePage: FcPageSpec = {
  id: "geofence",
  title: "geofence",
  help: "geofenceHelp",
  visual: FenceVisual,
  tools: FenceTools,
  search: ["boundary", "radius", "ceiling", "maximum altitude", "zones"],
  // A limit that is not switched on is not on the page either.
  problem: (v) => (has(CEILING)(v) && has(FLOOR)(v) ? heights(v) : null),
  groups: [
    { id: "fence", title: "fence", firmware: ["ardupilot"], fields: fields("FENCE_ENABLE", "FENCE_TYPE", "FENCE_ACTION") },
    {
      id: "limits", title: "fenceLimits", help: "fenceLimitsHelp", firmware: ["ardupilot"],
      fields: [
        field("FENCE_RADIUS", { showWhen: has(CIRCLE) }),
        field("FENCE_ALT_MAX", { vehicleClasses: NOT_ROVERS, showWhen: has(CEILING) }),
        field("FENCE_ALT_MIN", { vehicleClasses: NOT_ROVERS, showWhen: has(FLOOR) }),
        field("FENCE_MARGIN"),
      ],
    },
    // FENCE_TOTAL is the count of stored points, which the vehicle keeps itself.
    { id: "more", title: "fenceMore", firmware: ["ardupilot"], match: /^FENCE_(?!TOTAL$)/ },
    { id: "px4", title: "fence", firmware: ["px4"], fields: [...fields("GF_ACTION", "GF_MAX_HOR_DIST", "GF_MAX_VER_DIST"), field("GF_SOURCE", { valueLabels: { 0: "estimatedPosition", 1: "gpsPosition" } }), field("GF_PREDICT")] },
  ],
};
