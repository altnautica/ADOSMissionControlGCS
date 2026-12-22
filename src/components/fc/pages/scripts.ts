/**
 * @module fc/pages/scripts
 * @description Lua scripts that run on an ArduPilot flight controller: the
 * scripts on the vehicle, what they print, and the engine that runs them.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";

const ScriptTools = dynamic(() => import("@/components/fc/scripts/ScriptTools").then((m) => m.ScriptTools), { ssr: false });

const running = (v: FcValues) => v.get("SCR_ENABLE") !== 0;

export const scriptsPage: FcPageSpec = {
  id: "scripts",
  title: "scripts",
  help: "scriptsHelp",
  tools: ScriptTools,
  search: ["lua", "applet", "automation", "upload"],
  groups: [
    {
      id: "engine", title: "scriptEngine", help: "scriptEngineHelp",
      fields: [
        { param: "SCR_ENABLE", label: "scriptsRun" },
        { param: "SCR_HEAP_SIZE", label: "scriptMemory", unit: "kB", scale: 1 / 1024, showWhen: running },
        { param: "SCR_VM_I_COUNT", label: "scriptWork", showWhen: running },
        { param: "SCR_DEBUG_OPTS", label: "scriptReports", showWhen: running },
      ],
    },
    {
      id: "user", title: "scriptValues", help: "scriptValuesHelp", showWhen: running,
      fields: [1, 2, 3, 4, 5, 6].map((n) => ({ param: `SCR_USER${n}`, label: `scriptValue${n}` })),
    },
    { id: "more", title: "scriptMore", showWhen: running, match: /^SCR_/ },
  ],
};
