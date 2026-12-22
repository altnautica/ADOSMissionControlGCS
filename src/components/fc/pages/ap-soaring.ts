/**
 * @module fc/pages/ap-soaring
 * @description Gliding in rising air with the motor off.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const GlidePolarVisual = dynamic(() => import("@/components/fc/visuals/GlidePolarVisual").then((m) => m.GlidePolarVisual), { ssr: false });

export const soaringPage: FcPageSpec = {
  id: "ap-soaring",
  title: "soaring",
  help: "soaringHelp",
  visual: GlidePolarVisual,
  search: ["thermal", "glider", "sink rate", "polar"],
  groups: [
    { id: "use", title: "soaring", fields: fields("SOAR_ENABLE", "SOAR_VSPEED", "SOAR_MIN_THML_S", "SOAR_MIN_CRSE_S") },
    { id: "heights", title: "soaringHeights", help: "soaringHeightsHelp", fields: fields("SOAR_ALT_MIN", "SOAR_ALT_CUTOFF", "SOAR_ALT_MAX", "SOAR_MAX_RADIUS", "SOAR_MAX_DRIFT") },
    { id: "thermal", title: "thermalling", fields: fields("SOAR_THML_BANK", "SOAR_THML_ARSPD", "SOAR_THML_FLAP", "SOAR_CRSE_ARSPD", "SOAR_DIST_AHEAD") },
    { id: "polar", title: "glidePolar", help: "glidePolarHelp", fields: fields("SOAR_POLAR_CD0", "SOAR_POLAR_B", "SOAR_POLAR_K") },
    { id: "estimate", title: "thermalEstimate", match: /^SOAR_/ },
  ],
};
