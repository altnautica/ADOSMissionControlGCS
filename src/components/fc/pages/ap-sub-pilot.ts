/**
 * @module fc/pages/ap-sub-pilot
 * @description How a gamepad flies an underwater vehicle: what each button does and how
 * strongly the sticks push.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";

const SticksVisual = dynamic(() => import("@/components/fc/visuals/SticksVisual").then((m) => m.SticksVisual), { ssr: false });

const BUTTONS = 32;
/** What a common gamepad has; buttons beyond show once they do something. */
const USUAL = 16;

const lastUsed = (v: FcValues) => {
  let last = USUAL;
  for (let n = USUAL; n < BUTTONS; n++) if (v.get(`BTN${n}_FUNCTION`) || v.get(`BTN${n}_SFUNCTION`)) last = n + 1;
  return last;
};

export const subPilotPage: FcPageSpec = {
  id: "ap-sub-pilot",
  title: "subPilot",
  help: "subPilotHelp",
  visual: SticksVisual,
  search: ["joystick", "gamepad", "button", "gain", "lights"],
  groups: [
    { id: "gain", title: "stickGain", help: "stickGainHelp", match: /^JS_/ },
    { id: "speeds", title: "pilotSpeeds", match: /^PILOT_/ },
    {
      id: "buttons", title: "gamepadButtons", help: "gamepadButtonsHelp",
      match: /^BTN\d+_S?FUNCTION$/,
      table: {
        parse: /^BTN(?<row>\d+)_(?<col>\w+)$/, row: "buttonN", offset: 1, rows: lastUsed,
        columns: [{ col: "FUNCTION", label: "function" }, { col: "SFUNCTION", label: "withShift" }],
      },
    },
  ],
};
