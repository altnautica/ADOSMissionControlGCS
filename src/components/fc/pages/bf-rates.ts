/**
 * @module fc/pages/bf-rates
 * @description Betaflight's stick rates, for the rate profile picked in the title
 * row. What each number means depends on the rate model.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcValues, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { BfRateProfile } from "@/components/fc/workbench/ProfilePicker";
const RateModelDefaults = dynamic(() => import("@/components/fc/betaflight/RateModelDefaults").then((m) => m.RateModelDefaults), { ssr: false });
const RateCurveVisual = dynamic(() => import("@/components/fc/visuals/RateCurveVisual").then((m) => m.RateCurveVisual), { ssr: false });

/** `rates_type`. */
const RACEFLIGHT = 1;
const ACTUAL = 3;
const QUICK = 4;

const degrees = (label: string) => ({ label, scale: 10, step: 10, unit: "°/s" });
const factor = (label: string) => ({ label, scale: 0.01, step: 0.01, unit: "" });
/** The two numbers behind a curve hold degrees a second in some models and a factor in others. */
const rate = (param: string, name: string, model: string, inDegrees: readonly number[]): FcFieldSpec => ({
  param, label: name, kind: "slider",
  reads: (v: FcValues) => (inDegrees.includes(v.get("BF_RATES_TYPE") ?? 0) ? degrees(model) : factor(name)),
});
const axis = (id: string, title: string, rc: string, expo: string, sup: string, limit: string): FcGroupSpec => ({
  id, title,
  fields: [
    rate(rc, "rcRate", "centerRate", [RACEFLIGHT, ACTUAL]),
    rate(sup, "superRate", "maxRate", [ACTUAL, QUICK]),
    { param: expo, label: "expo", kind: "slider", scale: 0.01, step: 0.01 },
    { param: limit, label: "rateLimit", unit: "°/s", step: 10 },
  ],
});

export const bfRatesPage: FcPageSpec = {
  id: "rate-profiles",
  title: "stickRates",
  help: "bfRatesHelp",
  visual: RateCurveVisual,
  actions: BfRateProfile,
  tools: RateModelDefaults,
  search: ["rates", "expo", "super rate", "throttle curve"],
  groups: [
    { id: "model", title: "rateModel", help: "rateModelHelp", fields: [{ param: "BF_RATES_TYPE", label: "rateModel" }] },
    axis("roll", "rollAxis", "BF_RC_RATE", "BF_RC_EXPO", "BF_ROLL_RATE", "BF_ROLL_RATE_LIMIT"),
    axis("pitch", "pitchAxis", "BF_RC_PITCH_RATE", "BF_RC_PITCH_EXPO", "BF_PITCH_RATE", "BF_PITCH_RATE_LIMIT"),
    axis("yaw", "yawAxis", "BF_RC_YAW_RATE", "BF_RC_YAW_EXPO", "BF_YAW_RATE", "BF_YAW_RATE_LIMIT"),
    {
      id: "throttle", title: "throttle",
      fields: [
        { param: "BF_THROTTLE_MID", label: "throttleMid", unit: "%", step: 1 }, { param: "BF_THROTTLE_EXPO", label: "throttleExpo", unit: "%", step: 1 },
        { param: "BF_THROTTLE_LIMIT_TYPE", label: "throttleLimit" }, { param: "BF_THROTTLE_LIMIT_PERCENT", label: "throttleLimitAt", unit: "%", step: 1 },
        // Part of the PID profile since Betaflight 4.4.
        { param: "BF_RATES_TPA_RATE", label: "tpaRate", unit: "%", step: 1 }, { param: "BF_RATES_TPA_BREAKPOINT", label: "tpaBreakpoint", unit: "µs", step: 10 },
      ],
    },
  ],
};
