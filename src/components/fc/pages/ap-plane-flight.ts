/**
 * @module fc/pages/ap-plane-flight
 * @description The angles a plane may take, and how it takes off, returns and lands.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";

const ReturnVisual = dynamic(() => import("@/components/fc/visuals/ReturnVisual").then((m) => m.ReturnVisual), { ssr: false });

export const planeFlightPage: FcPageSpec = {
  id: "ap-plane-flight",
  title: "planeFlight",
  help: "planeFlightHelp",
  visual: ReturnVisual,
  search: ["bank angle", "takeoff", "auto land", "flare", "return altitude"],
  groups: [
    { id: "limits", title: "angleLimits", fields: fields("ROLL_LIMIT_DEG", "PTCH_LIM_MAX_DEG", "PTCH_LIM_MIN_DEG", "CRUISE_ALT_FLOOR", "STAB_PITCH_DOWN") },
    { id: "return", title: "returnHome", match: /^RTL_/ },
    { id: "takeoff", title: "takeoff", fields: fields("TKOFF_ALT", "TKOFF_DIST", "TKOFF_LVL_PITCH", "TKOFF_LVL_ALT", "TKOFF_THR_MAX", "TKOFF_ROTATE_SPD") },
    { id: "launch", title: "handLaunch", help: "handLaunchHelp", fields: fields("TKOFF_THR_MINACC", "TKOFF_THR_MINSPD", "TKOFF_THR_DELAY", "TKOFF_ACCEL_CNT", "TKOFF_THR_IDLE") },
    { id: "landing", title: "landing", fields: fields("LAND_TYPE", "LAND_FLARE_ALT", "LAND_FLARE_SEC", "LAND_PITCH_DEG", "LAND_FLAP_PERCNT", "LAND_THR_SLEW", "LAND_DISARMDELAY") },
    { id: "hover-return", title: "hoverReturn", match: /^Q_(RTL|LAND)_/ },
    { id: "hover-speeds", title: "hoverSpeeds", match: /^Q_(WP|LOIT|PILOT)_/ },
    { id: "takeoff-more", title: "takeoffMore", match: /^TKOFF_/ },
    // LAND_TYPE 1 is a deep stall, which has its own controller.
    { id: "deepstall", title: "deepstall", showWhen: (v) => v.get("LAND_TYPE") === 1, match: /^LAND_DS_/ },
    { id: "landing-more", title: "landingMore", match: /^LAND_/ },
  ],
};
