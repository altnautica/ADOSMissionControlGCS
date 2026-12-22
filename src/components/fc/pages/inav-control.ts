/**
 * @module fc/pages/inav-control
 * @description iNav's stick rates and throttle curve, for the control profile picked
 * in the title row.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavControlProfile } from "@/components/fc/workbench/ProfilePicker";
import { percent, PLANES } from "./inav-units";
const RateCurveVisual = dynamic(() => import("@/components/fc/visuals/RateCurveVisual").then((m) => m.RateCurveVisual), { ssr: false });

/** iNav stores turn rates in tens of degrees a second. */
const turnRate = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 10, step: 10, unit: "°/s" });

export const inavControlPage: FcPageSpec = {
  id: "inav-control-profile",
  title: "stickRates",
  help: "stickRatesHelp",
  visual: RateCurveVisual,
  actions: INavControlProfile,
  search: ["rates", "expo", "control profile", "throttle curve", "tpa"],
  groups: [
    {
      id: "rates", title: "turnRates",
      fields: [turnRate("roll_rate", "rollRate"), turnRate("pitch_rate", "pitchRate"), turnRate("yaw_rate", "yawRate")],
    },
    { id: "expo", title: "expo", help: "expoHelp", fields: [percent("rc_expo", "rollPitchExpo"), percent("rc_yaw_expo", "yawExpo")] },
    {
      id: "throttle", title: "throttle",
      fields: [
        percent("thr_mid", "throttleMid"),
        percent("thr_expo", "throttleExpo"),
        percent("tpa_rate", "tpaRate"),
        { param: "tpa_breakpoint", label: "tpaBreakpoint", unit: "µs", step: 10 },
        { param: "tpa_on_yaw", label: "tpaOnYaw" },
      ],
    },
    {
      id: "angles", title: "leanLimits",
      fields: [
        { param: "max_angle_inclination_rll", label: "maxRoll", scale: 0.1, step: 1, unit: "°" },
        { param: "max_angle_inclination_pit", label: "maxPitch", scale: 0.1, step: 1, unit: "°" },
      ],
    },
    {
      id: "manual", title: "manualMode", vehicleClasses: PLANES,
      fields: [
        percent("manual_roll_rate", "rollThrow"), percent("manual_pitch_rate", "pitchThrow"), percent("manual_yaw_rate", "yawThrow"),
        percent("manual_rc_expo", "rollPitchExpo"), percent("manual_rc_yaw_expo", "yawExpo"),
      ],
    },
  ],
};
