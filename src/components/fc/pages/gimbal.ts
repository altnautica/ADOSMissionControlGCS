/**
 * @module fc/pages/gimbal
 * @description The camera mount: what drives it, how far each axis may move
 * and how the pilot aims it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields } from "./fields";

const GimbalVisual = dynamic(() => import("@/components/fc/visuals/GimbalVisual").then((m) => m.GimbalVisual), { ssr: false });
const GimbalTools = dynamic(() => import("@/components/fc/gimbal/GimbalTools").then((m) => m.GimbalTools), { ssr: false });

/** ArduPilot counts mounts from "None"; PX4's input mode is -1 while the mount is off. */
const mounted = (v: FcValues) => v.get("MNT1_TYPE") !== 0;
const px4Mounted = (v: FcValues) => v.get("MNT_MODE_IN") !== -1;
/** PX4 only moves servos itself in this output mode. */
const drivesServos = (v: FcValues) => px4Mounted(v) && v.get("MNT_MODE_OUT") === 0;

const labelled = (names: Record<string, string>): FcFieldSpec[] => Object.entries(names).map(([param, label]) => ({ param, label }));

export const gimbalPage: FcPageSpec = {
  id: "gimbal",
  title: "gimbal",
  help: "gimbalHelp",
  visual: GimbalVisual,
  tools: GimbalTools,
  search: ["mount", "tilt", "pan", "stabilizer", "siyi", "gremsy", "storm32", "region of interest"],
  groups: [
    {
      id: "mount", title: "gimbalMount", help: "gimbalMountHelp", firmware: ["ardupilot", "other"],
      fields: [
        { param: "MNT1_TYPE", label: "gimbalType" },
        ...["MNT1_DEFLT_MODE", "MNT1_RC_RATE", "MNT1_OPTIONS"].map((param): FcFieldSpec => ({
          param, showWhen: mounted, ...(param === "MNT1_OPTIONS" ? { label: "options" } : param === "MNT1_RC_RATE" ? { label: "stickAimRate" } : { label: "modeAtStart" }),
        })),
      ],
    },
    {
      id: "limits", title: "gimbalLimits", firmware: ["ardupilot", "other"], showWhen: mounted,
      fields: labelled({
        MNT1_ROLL_MIN: "rollLowest", MNT1_ROLL_MAX: "rollHighest",
        MNT1_PITCH_MIN: "pitchLowest", MNT1_PITCH_MAX: "pitchHighest",
        MNT1_YAW_MIN: "yawLowest", MNT1_YAW_MAX: "yawHighest",
      }),
    },
    {
      id: "neutral", title: "gimbalNeutral", firmware: ["ardupilot", "other"], showWhen: mounted,
      fields: labelled({ MNT1_NEUTRAL_X: "roll", MNT1_NEUTRAL_Y: "pitch", MNT1_NEUTRAL_Z: "yaw" }),
    },
    {
      id: "retracted", title: "gimbalRetracted", firmware: ["ardupilot", "other"], showWhen: mounted,
      fields: labelled({ MNT1_RETRACT_X: "roll", MNT1_RETRACT_Y: "pitch", MNT1_RETRACT_Z: "yaw" }),
    },
    { id: "more", title: "gimbalMore", firmware: ["ardupilot", "other"], showWhen: mounted, match: /^MNT1_/ },
    { id: "second", title: "secondGimbal", firmware: ["ardupilot", "other"], fields: [{ param: "MNT2_TYPE", label: "gimbalType" }] },
    { id: "secondMore", title: "secondGimbalMore", firmware: ["ardupilot", "other"], showWhen: (v) => (v.get("MNT2_TYPE") ?? 0) !== 0, match: /^MNT2_/ },

    {
      id: "px4-mount", title: "gimbalMount", firmware: ["px4"],
      fields: [
        { param: "MNT_MODE_IN", label: "gimbalInput" },
        { param: "MNT_MODE_OUT", label: "gimbalOutput", showWhen: px4Mounted },
        { param: "MNT_DO_STAB", label: "gimbalStabilize", showWhen: drivesServos },
      ],
    },
    {
      id: "px4-stick", title: "gimbalStick", help: "gimbalStickHelp", firmware: ["px4"], showWhen: px4Mounted,
      fields: labelled({
        MNT_RC_IN_MODE: "stickSets", MNT_MAN_ROLL: "roll", MNT_MAN_PITCH: "pitch", MNT_MAN_YAW: "yaw",
        MNT_RATE_PITCH: "pitchRate", MNT_RATE_YAW: "yawRate",
      }),
    },
    {
      id: "px4-range", title: "gimbalRange", help: "gimbalRangeHelp", firmware: ["px4"], showWhen: drivesServos,
      fields: labelled({
        MNT_RANGE_ROLL: "roll", MNT_RANGE_PITCH: "pitch", MNT_MIN_PITCH: "pitchLowest", MNT_MAX_PITCH: "pitchHighest", MNT_RANGE_YAW: "yaw",
        MNT_OFF_ROLL: "rollOffset", MNT_OFF_PITCH: "pitchOffset", MNT_OFF_YAW: "yawOffset",
      }),
    },
    {
      id: "px4-more", title: "gimbalMore", firmware: ["px4"], showWhen: px4Mounted,
      fields: [...labelled({ MNT_LND_P_MIN: "pitchLowestLanded", MNT_LND_P_MAX: "pitchHighestLanded" }), ...fields("MNT_MAV_SYSID", "MNT_MAV_COMPID")],
    },
  ],
};
