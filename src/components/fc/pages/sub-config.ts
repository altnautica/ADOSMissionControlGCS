/**
 * @module fc/pages/sub-config
 * @description The hull of an underwater vehicle: which way its thrusters push, its leak
 * sensors, its lights and the water it is in.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { thrustersOf } from "@/components/fc/visuals/airframe-geometry";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered } from "./fields";

const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });

export const subPage: FcPageSpec = {
  id: "sub-config",
  title: "sub",
  help: "subHelp",
  visual: AirframeVisual,
  search: ["thruster", "leak", "lights", "depth", "salt water"],
  groups: [
    {
      id: "thrusters", title: "thrusterDirections", help: "thrusterDirectionsHelp",
      // A frame whose layout is not known keeps them all.
      fields: numbered(1, 12, (n) => [{ param: `MOT_${n}_DIRECTION`, label: `thruster${n}`, showWhen: (v) => n <= (thrustersOf(v).length || 12) }]),
    },
    { id: "coupling", title: "thrusterCoupling", fields: fields("MOT_FV_CPLNG_K") },
    {
      id: "leak", title: "leakSensors", help: "leakSensorsHelp",
      fields: numbered(1, 3, (n) => [`LEAK${n}_PIN`, `LEAK${n}_LOGIC`]),
      table: {
        parse: /^LEAK(?<row>\d)_(?<col>\w+)$/, row: "leakN",
        columns: [{ col: "PIN", label: "pin" }, { col: "LOGIC", label: "leakLevel" }],
      },
    },
    {
      id: "water", title: "water",
      fields: [
        ...fields("BARO_SPEC_GRAV", "SURFACE_DEPTH"),
        { param: "SURFACE_MAX_THR", label: "surfaceThrottle", scale: 100, step: 1, unit: "%" },
        { param: "SURFTRAK_DEPTH", label: "bottomFollowBelow", scale: 0.01, step: 0.05, unit: "m" },
      ],
    },
  ],
};
