/**
 * @module fc/pages/px4-mission
 * @description What PX4 asks of a mission, when a waypoint counts as reached and
 * how the vehicle waits in the air.
 * @license GPL-3.0-only
 */

import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { labelled } from "./fields";

const HOVERS: VehicleClass[] = ["copter", "vtol"];
const WINGED: VehicleClass[] = ["plane", "vtol"];

export const px4MissionPage: FcPageSpec = {
  id: "px4-mission",
  title: "px4Mission",
  help: "px4MissionHelp",
  search: ["takeoff altitude", "acceptance radius", "waypoint", "loiter radius", "hold"],
  groups: [
    {
      id: "start", title: "missionStart",
      fields: labelled({ MIS_TAKEOFF_ALT: "takeoffHeight", MIS_TKO_LAND_REQ: "missionNeeds", MIS_DIST_1WP: "firstWaypointLimit" }),
    },
    {
      id: "reached", title: "missionReached", help: "missionReachedHelp",
      fields: [
        ...labelled({ NAV_ACC_RAD: "waypointRadius" }),
        ...labelled({ NAV_MC_ALT_RAD: "hoverHeightWithin" }, { vehicleClasses: HOVERS }),
        ...labelled({ NAV_FW_ALT_RAD: "wingHeightWithin", NAV_FW_ALTL_RAD: "landingHeightWithin" }, { vehicleClasses: WINGED }),
        ...labelled({ MIS_YAW_ERR: "headingWithin", MIS_YAW_TMT: "headingWait" }),
      ],
    },
    {
      id: "hold", title: "missionHold", help: "missionHoldHelp",
      fields: [
        ...labelled({ NAV_LOITER_RAD: "loiterRadius" }, { vehicleClasses: WINGED }),
        ...labelled({ NAV_MIN_LTR_ALT: "lowestHold", NAV_MIN_GND_DIST: "lowestAboveGround" }),
      ],
    },
    {
      id: "landing", title: "missionLanding", vehicleClasses: WINGED,
      fields: [...labelled({ MIS_LND_ABRT_ALT: "abortClimb" }), ...labelled({ NAV_FORCE_VT: "hoverEnds" }, { vehicleClasses: ["vtol"] })],
    },
    { id: "payload", title: "missionPayload", fields: labelled({ MIS_COMMAND_TOUT: "payloadWait", MIS_MNT_YAW_CTL: "gimbalToHeading" }) },
  ],
};
