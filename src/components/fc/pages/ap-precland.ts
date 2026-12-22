/**
 * @module fc/pages/ap-precland
 * @description Landing on a target the vehicle can see: a beacon or a marker.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const RangeVisual = dynamic(() => import("@/components/fc/visuals/RangeVisual").then((m) => m.RangeVisual), { ssr: false });

export const preclandPage: FcPageSpec = {
  id: "ap-precland",
  title: "precland",
  help: "preclandHelp",
  visual: RangeVisual,
  search: ["precision landing", "ir-lock", "beacon", "marker"],
  groups: [
    { id: "sensor", title: "landingTarget", fields: fields("PLND_ENABLED", "PLND_TYPE", "PLND_BUS", "PLND_EST_TYPE") },
    { id: "lost", title: "targetLost", help: "targetLostHelp", fields: fields("PLND_STRICT", "PLND_RET_MAX", "PLND_RET_BEHAVE", "PLND_TIMEOUT", "PLND_ALT_MIN", "PLND_ALT_MAX") },
    { id: "mount", title: "cameraMounting", match: /^PLND_(CAM_|LAND_OFS|YAW_ALIGN)/ },
    { id: "descent", title: "landingDescent", match: /^PLND_/ },
  ],
};
