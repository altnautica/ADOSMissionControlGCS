/**
 * @module fc/pages/px4-autotune
 * @description PX4 finds its own rate gains by shaking the craft gently in flight.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

export const px4AutotunePage: FcPageSpec = {
  id: "px4-autotune",
  title: "autotune",
  help: "autotuneHelp",
  visual: ResponseVisual,
  search: ["automatic tuning", "gains"],
  groups: [
    { id: "copter", title: "autotuneCopter", help: "autotuneRunHelp", vehicleClasses: ["copter", "vtol"], fields: fields("MC_AT_EN", "MC_AT_START", "MC_AT_APPLY", "MC_AT_RISE_TIME", "MC_AT_SYSID_AMP") },
    { id: "wing", title: "autotuneWing", help: "autotuneRunHelp", vehicleClasses: ["plane", "vtol"], fields: fields("FW_AT_START", "FW_AT_APPLY", "FW_AT_AXES", "FW_AT_MAN_AUX") },
    { id: "signal", title: "autotuneSignal", vehicleClasses: ["plane", "vtol"], match: /^FW_AT_SYSID_/ },
  ],
};
