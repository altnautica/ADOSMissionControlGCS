/**
 * @module fc/pages/tecs
 * @description How a plane trades speed against height, and how tightly it follows its
 * path.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields } from "./field-labels";
import { airspeedOrder } from "./ordered";

const SpeedEnvelopeVisual = dynamic(() => import("@/components/fc/visuals/SpeedEnvelopeVisual").then((m) => m.SpeedEnvelopeVisual), { ssr: false });

export const tecsPage: FcPageSpec = {
  id: "tecs",
  title: "tecs",
  help: "tecsHelp",
  visual: SpeedEnvelopeVisual,
  search: ["climb rate", "sink rate", "l1", "speed weight", "path tracking"],
  problem: airspeedOrder,
  groups: [
    { id: "speeds", title: "airspeeds", fields: fields("AIRSPEED_CRUISE", "AIRSPEED_MIN", "AIRSPEED_MAX", "AIRSPEED_STALL") },
    { id: "rates", title: "climbAndSink", fields: fields("TECS_CLMB_MAX", "TECS_SINK_MIN", "TECS_SINK_MAX", "TECS_PITCH_MAX", "TECS_PITCH_MIN") },
    {
      id: "energy", title: "energyControl", help: "energyControlHelp",
      fields: fields("TECS_SPDWEIGHT", "TECS_TIME_CONST", "TECS_THR_DAMP", "TECS_INTEG_GAIN", "TECS_PTCH_DAMP", "TECS_RLL2THR"),
    },
    { id: "path", title: "pathTracking", help: "pathTrackingHelp", match: /^NAVL1_/ },
    { id: "landing", title: "energyLanding", match: /^TECS_(LAND|FLARE|APPR)_/ },
    { id: "more", title: "energyMore", match: /^TECS_/ },
  ],
};
