/**
 * @module fc/pages/ap-throttle
 * @description How much throttle the plane may use, and what it does as it gets
 * slow.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { labelled } from "./fields";
import { ordered } from "./ordered";

const SpeedEnvelopeVisual = dynamic(() => import("@/components/fc/visuals/SpeedEnvelopeVisual").then((m) => m.SpeedEnvelopeVisual), { ssr: false });

export const planeThrottlePage: FcPageSpec = {
  id: "ap-throttle",
  title: "planeThrottle",
  help: "planeThrottleHelp",
  visual: SpeedEnvelopeVisual,
  search: ["cruise throttle", "throttle limit", "slew rate", "stall", "ground speed"],
  problem: ordered([{ below: "THR_MIN", above: "THR_MAX", strict: true, says: "throttleMinBelowMax" }]),
  groups: [
    {
      id: "throttle", title: "throttle", help: "planeThrottleReverseHelp",
      fields: labelled({ THR_MAX: "maxThrottle", THR_MIN: "minThrottle", TRIM_THROTTLE: "cruiseThrottle", THR_SLEWRATE: "throttleSlew" }),
    },
    { id: "slow", title: "slowFlight", fields: labelled({ STALL_PREVENTION: "stallPrevention", MIN_GROUNDSPEED: "minGroundSpeed" }) },
    { id: "surfaces", title: "surfaceScaling", help: "surfaceScalingHelp", fields: labelled({ SCALING_SPEED: "scalingSpeed" }) },
    { id: "more", title: "throttleMore", fields: labelled({ THR_PASS_STAB: "stickThrottleStabilized", THR_SUPP_MAN: "stickThrottleWaiting" }) },
  ],
};
