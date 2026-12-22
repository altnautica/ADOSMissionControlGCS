/**
 * @module fc/pages/modes
 * @description The six positions of the mode switch and the flight mode of each.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered, on } from "./fields";

const ModeTrackVisual = dynamic(() => import("@/components/fc/visuals/ModeTrackVisual").then((m) => m.ModeTrackVisual), { ssr: false });

const slots = (prefix: string): FcFieldSpec[] =>
  numbered(1, 6, (n) => [{ param: `${prefix}${n}`, label: `modePosition${n}` }]);

export const modesPage: FcPageSpec = {
  id: "modes",
  title: "modes",
  help: "modesHelp",
  visual: ModeTrackVisual,
  search: ["flight mode", "mode switch", "loiter", "stabilize", "simple mode"],
  groups: [
    { id: "slots", title: "switchPositions", firmware: ["ardupilot", "other"], vehicleClasses: ["copter", "plane", "vtol", "sub"], fields: slots("FLTMODE") },
    { id: "rover-slots", title: "switchPositions", firmware: ["ardupilot"], vehicleClasses: ["rover"], fields: slots("MODE") },
    {
      id: "switch", title: "modeSwitch", help: "modeSwitchHelp", firmware: ["ardupilot", "other"],
      fields: [
        { param: "FLTMODE_CH", label: "modeChannel", vehicleClasses: ["copter", "plane", "vtol", "sub"] },
        { param: "MODE_CH", label: "modeChannel", vehicleClasses: ["rover"] },
        ...on(["copter", "plane", "vtol", "rover"], "INITIAL_MODE"),
      ],
    },
    { id: "simple", title: "simpleModes", help: "simpleModesHelp", firmware: ["ardupilot"], vehicleClasses: ["copter"], fields: fields("SIMPLE", "SUPER_SIMPLE") },
    { id: "rover-simple", title: "simpleModes", firmware: ["ardupilot"], vehicleClasses: ["rover"], fields: fields("SIMPLE_TYPE") },
    { id: "gcs", title: "blockedModes", help: "blockedModesHelp", firmware: ["ardupilot"], vehicleClasses: ["copter", "plane", "vtol", "rover"], fields: fields("FLTMODE_GCSBLOCK") },

    { id: "px4-slots", title: "switchPositions", firmware: ["px4"], fields: slots("COM_FLTMODE") },
    { id: "px4-switch", title: "modeSwitch", help: "px4ModeSwitchHelp", firmware: ["px4"], fields: [{ param: "RC_MAP_FLTMODE", label: "modeChannel" }, ...fields("RC_MAP_FLTM_BTN")] },
  ],
};
