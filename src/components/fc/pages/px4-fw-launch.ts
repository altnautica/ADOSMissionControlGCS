/**
 * @module fc/pages/px4-fw-launch
 * @description How a winged PX4 aircraft leaves the ground, from a runway or by
 * hand, and how it comes down on its wing.
 * @license GPL-3.0-only
 */

import type { FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { labelled } from "./fields";
import { ordered } from "./ordered";

const runway = (v: FcValues) => v.get("RWTO_TKOFF") === 1;
const thrown = (v: FcValues) => v.get("FW_LAUN_DETCN_ON") === 1;

export const px4LaunchPage: FcPageSpec = {
  id: "px4-fw-launch",
  title: "px4Launch",
  help: "px4LaunchHelp",
  search: ["runway", "hand launch", "catapult", "flare", "touchdown", "glide slope"],
  problem: ordered([{ below: "FW_LND_FL_PMIN", above: "FW_LND_FL_PMAX", strict: true, says: "flarePitchCrossed" }]),
  groups: [
    { id: "climb", title: "climbOut", fields: labelled({ FW_TKO_PITCH_MIN: "minPitch", FW_TKO_AIRSPD: "takeoffAirspeed" }) },
    {
      id: "runway", title: "runwayTakeoff",
      fields: [
        ...labelled({ RWTO_TKOFF: "enabled" }),
        ...labelled({
          RWTO_MAX_THR: "maxThrottle", RWTO_RAMP_TIME: "throttleRamp", RWTO_ROT_AIRSPD: "rotateSpeed", RWTO_ROT_TIME: "rotateTime",
          RWTO_HDG: "rollHeading", RWTO_NUDGE: "steerByStick", RWTO_PSP: "rollPitch", RWTO_NPFG_PERIOD: "steeringPeriod",
        }, { showWhen: runway }),
      ],
    },
    {
      id: "throw", title: "handLaunch", help: "px4HandLaunchHelp",
      fields: [
        ...labelled({ FW_LAUN_DETCN_ON: "enabled" }),
        ...labelled({ FW_LAUN_AC_THLD: "launchAcceleration", FW_LAUN_AC_T: "launchHeldFor", FW_LAUN_MOT_DEL: "motorDelay", FW_LAUN_CS_LK_DY: "surfacesLocked" }, { showWhen: thrown }),
      ],
    },
    {
      id: "approach", title: "approachPath",
      fields: labelled({ FW_LND_ANG: "steepestApproach", FW_LND_AIRSPD: "approachAirspeed", FW_LND_EARLYCFG: "earlyLandingSetup", FW_LND_USETER: "terrainInLanding", FW_LND_ABORT: "abortLandingWhen", FW_LND_THRTC_SC: "lowFlightResponse" }),
    },
    {
      id: "flare", title: "flare", help: "flareHelp",
      fields: labelled({ FW_LND_FLALT: "flareHeight", FW_LND_FL_TIME: "flareTime", FW_LND_FL_SINK: "flareSink", FW_LND_FL_PMIN: "minPitch", FW_LND_FL_PMAX: "maxPitchAngle" }),
    },
    { id: "touchdown", title: "touchdown", fields: labelled({ FW_LND_TD_TIME: "touchdownAfter", FW_LND_NUDGE: "nudgeTouchdown", FW_LND_TD_OFF: "nudgeLimit" }) },
  ],
};
