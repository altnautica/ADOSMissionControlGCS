/**
 * @module fc/pages/ap-balance
 * @description A rover that balances on two wheels, and driving onto a dock by a
 * marker the vehicle can see.
 * @license GPL-3.0-only
 */

import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { labelled } from "./fields";

const BALANCE_BOT = 3;
const onTwoWheels = (v: FcValues) => v.get("FRAME_CLASS") === BALANCE_BOT;

export const balancePage: FcPageSpec = {
  id: "ap-balance",
  title: "balance",
  help: "balanceHelp",
  search: ["balance bot", "two wheels", "dock", "charging station", "marker", "precision landing"],
  groups: [
    { id: "lean", title: "balanceLean", help: "balanceLeanHelp", showWhen: onTwoWheels, fields: labelled({ BAL_PITCH_MAX: "balancePitch", BAL_PITCH_TRIM: "balanceTrim" }) },
    {
      id: "gains", title: "balanceGains", showWhen: onTwoWheels,
      fields: labelled({ ATC_BAL_P: "gainP", ATC_BAL_I: "gainI", ATC_BAL_D: "gainD", ATC_BAL_FF: "gainFF", ATC_BAL_PIT_FF: "balanceFeedforward", ATC_BAL_IMAX: "gainIMax" }),
    },
    { id: "gains-more", title: "balanceMore", showWhen: onTwoWheels, match: /^ATC_BAL_/, fields: labelled({ ATC_BAL_LIM_TC: "balanceLimitTime", ATC_BAL_LIM_THR: "balanceLimitThrottle", ATC_BAL_FLTT: "filterTarget", ATC_BAL_FLTE: "filterError", ATC_BAL_FLTD: "filterD" }) },
    {
      id: "dock", title: "docking",
      fields: labelled({ DOCK_SPEED: "dockSpeed", DOCK_STOP_DIST: "dockStop", DOCK_DIR: "dockHeading", DOCK_HDG_CORR_EN: "dockStraighten", DOCK_HDG_CORR_WT: "dockStraightenBy" }),
    },
    { id: "target", title: "landingTarget", help: "dockTargetHelp", fields: labelled({ PLND_ENABLED: "enabled", PLND_TYPE: "sensorModel", PLND_ORIENT: "pointing", PLND_BUS: "targetBus" }) },
    { id: "target-more", title: "dockTargetMore", match: /^PLND_/ },
  ],
};
