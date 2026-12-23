/**
 * @module fc/pages/bf-alignment
 * @description How Betaflight's board sits in the craft and which frame it flies.
 * Everything here is read when the board starts.
 * @license GPL-3.0-only
 */

import { createElement } from "react";
import dynamic from "next/dynamic";
import { MoreSettings } from "@/components/fc/msp/MoreSettings";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
const AttitudeVisual = dynamic(() => import("@/components/fc/visuals/AttitudeVisual").then((m) => m.AttitudeVisual), { ssr: false });

const degrees = (param: string, label: string): FcFieldSpec => ({ param, label, unit: "°", step: 1 });
/** The orientation that reads the three compass angles. */
const CUSTOM = 9;
const compass = (param: string, label: string): FcFieldSpec => ({
  param, label, unit: "°", scale: 0.1, step: 1, showWhen: (v) => v.get("BF_ALIGN_MAG") === CUSTOM,
});

export const bfAlignmentPage: FcPageSpec = {
  id: "bf-alignment",
  title: "alignmentAndMixer",
  help: "alignmentAndMixerHelp",
  visual: AttitudeVisual,
  tools: () => createElement(MoreSettings, { page: "bf-settings", names: ["mixer_type", "gyro_enabled_bitmask", "mag_hardware"] }),
  search: ["board orientation", "rotation", "mounting", "frame", "props out", "quad x", "compass", "magnetometer"],
  confirm: (_, changed) => (changed.has("BF_MIXER") || changed.has("BF_MIXER_YAW_REVERSED") ? { key: "mixerChange" } : null),
  groups: [
    {
      id: "board", title: "boardAlignment", help: "boardAlignmentHelp",
      fields: [degrees("BF_ALIGN_BOARD_ROLL", "rollAngle"), degrees("BF_ALIGN_BOARD_PITCH", "pitchAngle"), degrees("BF_ALIGN_BOARD_YAW", "yawAngle")],
    },
    {
      id: "compass", title: "compass",
      fields: [
        { param: "BF_ALIGN_MAG", label: "compassTurned" },
        compass("BF_ALIGN_MAG_ROLL", "rollAngle"), compass("BF_ALIGN_MAG_PITCH", "pitchAngle"), compass("BF_ALIGN_MAG_YAW", "yawAngle"),
      ],
    },
    { id: "mixer", title: "frame", help: "bfMixerHelp", fields: [{ param: "BF_MIXER", label: "frame" }, { param: "BF_MIXER_YAW_REVERSED", label: "yawReversed" }] },
  ],
};
