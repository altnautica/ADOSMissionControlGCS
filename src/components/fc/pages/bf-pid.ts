/**
 * @module fc/pages/bf-pid
 * @description Betaflight's gains for the PID profile picked in the title row.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { BfPidProfile } from "@/components/fc/workbench/ProfilePicker";
const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

const axis = (name: string, title: string): FcGroupSpec => ({
  id: name.toLowerCase(), title,
  fields: [
    { param: `BF_PID_${name}_P`, label: "gainP" },
    { param: `BF_PID_${name}_I`, label: "gainI" },
    { param: `BF_PID_${name}_D`, label: "gainD" },
    { param: `BF_PID_${name}_F`, label: "gainFf" },
  ],
});

export const bfPidPage: FcPageSpec = {
  id: "bf-pid",
  title: "pidGains",
  help: "pidGainsHelp",
  visual: ResponseVisual,
  actions: BfPidProfile,
  search: ["pid", "gains", "tuning", "feed forward", "feedforward"],
  groups: [
    axis("ROLL", "rollAxis"),
    axis("PITCH", "pitchAxis"),
    axis("YAW", "yawAxis"),
    {
      id: "level", title: "selfLevel",
      fields: [{ param: "BF_PID_LEVEL_P", label: "levelStrength" }, { param: "BF_PID_LEVEL_I", label: "horizonStrength" }, { param: "BF_PID_LEVEL_D", label: "horizonPoint" }],
    },
  ],
};
