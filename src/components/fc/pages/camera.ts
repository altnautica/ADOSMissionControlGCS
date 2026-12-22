/**
 * @module fc/pages/camera
 * @description What fires the shutter, how often, and what one photo covers
 * on the ground.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const CameraVisual = dynamic(() => import("@/components/fc/visuals/CameraVisual").then((m) => m.CameraVisual), { ssr: false });
const CameraTools = dynamic(() => import("@/components/fc/gimbal/CameraTools").then((m) => m.CameraTools), { ssr: false });

const fitted = (v: FcValues) => v.get("CAM1_TYPE") !== 0;
/** Shutter types, from CAM1_TYPE. */
const SERVO = 1;
const RELAY = 2;
const MOUNT = 4;
const RUNCAM = 8;
const forType = (type: number, param: string, label: string): FcFieldSpec => ({ param, label, showWhen: (v) => v.get("CAM1_TYPE") === type });

const triggers = (v: FcValues) => v.get("TRIG_MODE") !== 0;
const inMode = (...modes: number[]) => (v: FcValues) => modes.includes(v.get("TRIG_MODE") ?? 0);
/** TRIG_INTERFACE: a plain pin, or a servo pulse. */
const throughPin = (v: FcValues) => v.get("TRIG_INTERFACE") === 1;
const throughPulse = (v: FcValues) => v.get("TRIG_INTERFACE") === 4;

export const cameraPage: FcPageSpec = {
  id: "camera",
  title: "camera",
  help: "cameraHelp",
  visual: CameraVisual,
  tools: CameraTools,
  search: ["shutter", "trigger", "survey", "overlap", "runcam", "thermal", "photo"],
  groups: [
    {
      id: "shutter", title: "shutter", firmware: ["ardupilot", "other"],
      fields: [
        { param: "CAM1_TYPE", label: "shutterType" },
        forType(SERVO, "CAM1_SERVO_ON", "pulsePressed"),
        forType(SERVO, "CAM1_SERVO_OFF", "pulseReleased"),
        forType(RELAY, "CAM1_RELAY_ON", "relayPressed"),
        forType(MOUNT, "CAM1_MNT_INST", "whichGimbal"),
        { param: "CAM1_DURATION", label: "shutterHeld", showWhen: fitted },
        { param: "CAM1_OPTIONS", label: "options", showWhen: fitted },
      ],
    },
    {
      id: "timing", title: "photoSpacing", help: "photoSpacingHelp", firmware: ["ardupilot", "other"], showWhen: fitted,
      fields: [
        { param: "CAM1_TRIGG_DIST", label: "photoEvery" },
        { param: "CAM1_INTRVAL_MIN", label: "photoGap" },
        { param: "CAM_MAX_ROLL", label: "photoMaxRoll" },
        { param: "CAM_AUTO_ONLY", label: "photoWhen" },
      ],
    },
    {
      id: "lens", title: "lens", firmware: ["ardupilot", "other"], showWhen: fitted,
      fields: [{ param: "CAM1_HFOV", label: "fovAcross" }, { param: "CAM1_VFOV", label: "fovAlong" }],
    },
    {
      id: "feedback", title: "photoFeedback", help: "photoFeedbackHelp", firmware: ["ardupilot", "other"], showWhen: fitted,
      fields: [{ param: "CAM1_FEEDBAK_PIN", label: "pin" }, { param: "CAM1_FEEDBAK_POL", label: "polarity" }],
    },
    { id: "thermal", title: "thermalCamera", firmware: ["ardupilot", "other"], showWhen: (v) => v.get("CAM1_TYPE") === MOUNT, match: /^CAM1_THERM_/ },
    { id: "runcam", title: "runcam", firmware: ["ardupilot", "other"], showWhen: (v) => v.get("CAM1_TYPE") === RUNCAM, match: /^CAM1_RC_/ },
    { id: "second", title: "secondCamera", firmware: ["ardupilot", "other"], fields: [{ param: "CAM2_TYPE", label: "shutterType" }] },
    { id: "secondMore", title: "secondCameraMore", firmware: ["ardupilot", "other"], showWhen: (v) => (v.get("CAM2_TYPE") ?? 0) !== 0, match: /^CAM2_/ },

    {
      id: "px4-trigger", title: "shutter", firmware: ["px4"],
      fields: [
        { param: "TRIG_MODE", label: "photoWhen" },
        { param: "TRIG_INTERFACE", label: "shutterType", showWhen: triggers },
        { param: "TRIG_ACT_TIME", label: "shutterHeld", showWhen: triggers },
        { param: "TRIG_PWM_SHOOT", label: "pulsePressed", showWhen: (v) => triggers(v) && throughPulse(v) },
        { param: "TRIG_PWM_NEUTRAL", label: "pulseReleased", showWhen: (v) => triggers(v) && throughPulse(v) },
        { param: "TRIG_POLARITY", label: "polarity", showWhen: (v) => triggers(v) && throughPin(v) },
      ],
    },
    {
      id: "px4-timing", title: "photoSpacing", firmware: ["px4"], showWhen: triggers,
      fields: [
        { param: "TRIG_DISTANCE", label: "photoEvery", showWhen: inMode(3, 4) },
        { param: "TRIG_INTERVAL", label: "photoInterval", showWhen: inMode(1, 2) },
        { param: "TRIG_MIN_INTERVA", label: "photoGap" },
      ],
    },
  ],
};
