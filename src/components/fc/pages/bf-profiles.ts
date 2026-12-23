/**
 * @module fc/pages/bf-profiles
 * @description The settings that decide when a Betaflight PID profile is used.
 * Their page names and copies profiles as well.
 * @license GPL-3.0-only
 */

import type { FcPageSpec } from "@/components/fc/workbench/page-spec";

export const bfProfilesPage: FcPageSpec = {
  id: "bf-profiles",
  title: "profiles",
  help: "profilesHelp",
  search: ["profile name", "copy profile", "pid profile", "rate profile", "battery cells"],
  groups: [
    {
      id: "use", title: "profileUse", help: "profileUseHelp",
      fields: [
        { param: "BF_AUTO_PROFILE_CELLS", label: "profileCells" },
        { param: "BF_MOTOR_OUTPUT_LIMIT", label: "motorOutputLimit", unit: "%", step: 1 },
      ],
    },
  ],
};
