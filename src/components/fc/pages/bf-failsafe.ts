/**
 * @module fc/pages/bf-failsafe
 * @description What Betaflight does when the radio signal is lost.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
const FailsafeVisual = dynamic(() => import("@/components/fc/visuals/FailsafeVisual").then((m) => m.FailsafeVisual), { ssr: false });

/** Betaflight keeps these times in tenths of a second. */
const tenths = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.1, step: 0.1, unit: "s" });

export const bfFailsafePage: FcPageSpec = {
  id: "bf-failsafe",
  title: "failsafe",
  help: "failsafeHelp",
  visual: FailsafeVisual,
  search: ["signal loss", "gps rescue", "drop", "link lost"],
  groups: [
    {
      id: "action", title: "failsafeAction",
      fields: [
        { param: "BF_FS_PROCEDURE", label: "failsafeProcedure" },
        { param: "BF_FS_THROTTLE", label: "landingThrottle", unit: "µs", step: 10, showWhen: (v) => v.get("BF_FS_PROCEDURE") === 0 },
        { ...tenths("BF_FS_OFF_DELAY", "motorsOffDelay"), showWhen: (v) => v.get("BF_FS_PROCEDURE") === 0 },
      ],
    },
    {
      id: "trigger", title: "failsafeTrigger", help: "failsafeTriggerHelp",
      fields: [tenths("BF_FS_DELAY", "signalLossDelay"), { param: "BF_FS_SWITCH_MODE", label: "failsafeSwitch" }, tenths("BF_FS_THROTTLE_LOW_DELAY", "throttleLowDelay")],
    },
  ],
};
