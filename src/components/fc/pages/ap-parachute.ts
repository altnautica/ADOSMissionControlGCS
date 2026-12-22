/**
 * @module fc/pages/ap-parachute
 * @description When the parachute opens and what releases it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const ParachuteVisual = dynamic(() => import("@/components/fc/visuals/ParachuteVisual").then((m) => m.ParachuteVisual), { ssr: false });

export const parachutePage: FcPageSpec = {
  id: "ap-parachute",
  title: "parachute",
  help: "parachuteHelp",
  visual: ParachuteVisual,
  search: ["chute", "emergency"],
  groups: [
    { id: "release", title: "parachuteRelease", fields: fields("CHUTE_ENABLED", "CHUTE_ALT_MIN", "CHUTE_CRT_SINK", "CHUTE_DELAY_MS", "CHUTE_OPTIONS") },
    { id: "mechanism", title: "parachuteMechanism", match: /^CHUTE_/ },
  ],
};
