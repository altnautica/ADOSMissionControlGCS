/**
 * @module fc/pages/inav-table-fields
 * @description The named settings that belong to iNav pages made of a table:
 * safehomes, geozones, servos and the mixer. The page draws the fields itself;
 * the settings search finds them here.
 * @license GPL-3.0-only
 */

import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import { COPTERS, PLANES, hertz, metres, pulse } from "./inav-units";

export const inavSafehomeFields: FcPageSpec = {
  id: "safehome",
  title: "safehome",
  help: "safehomeHelp",
  search: ["safe home", "return to home", "rth", "landing place"],
  groups: [
    { id: "use", title: "safehomeUse", help: "safehomeUseHelp", fields: [{ param: "safehome_usage_mode", label: "useSafehomes" }, metres("safehome_max_distance", "safehomeDistance")] },
  ],
};

export const inavGeozoneFields: FcPageSpec = {
  id: "geozone",
  title: "geozones",
  help: "geozonesHelp",
  search: ["no fly zone", "fence", "boundary", "keep out"],
  groups: [
    {
      id: "zones", title: "geozoneBehaviour", help: "geozoneBehaviourHelp",
      fields: [
        metres("geozone_detection_distance", "zoneSeenFrom"), metres("geozone_avoid_altitude_range", "zoneClimbOver"), metres("geozone_safe_altitude_distance", "zoneHeightMargin"),
        { ...metres("geozone_mr_stop_distance", "zoneStopBefore"), vehicleClasses: COPTERS },
        { param: "geozone_no_way_home_action", label: "zoneNoWayHome" },
        { param: "geozone_safehome_as_inclusive", label: "zoneAroundSafehome" },
        { param: "geozone_safehome_zone_action", label: "zoneSafehomeAction", showWhen: (v) => v.get("geozone_safehome_as_inclusive") === 1 },
      ],
    },
  ],
};

export const inavServoFields: FcPageSpec = {
  id: "inav-servos",
  title: "servos",
  help: "servosHelp",
  search: ["servo rate", "pwm", "sbus servo", "travel", "endpoint"],
  groups: [
    {
      id: "signal", title: "servoSignal", help: "servoSignalHelp",
      fields: [
        { param: "servo_protocol", label: "servoProtocol" }, { ...hertz("servo_pwm_rate", "servoRate"), step: 10 }, hertz("servo_lpf_hz", "servoSmoothing"),
        pulse("servo_center_pulse", "servoCentre"), { ...pulse("flaperon_throw_offset", "flaperonThrow"), vehicleClasses: PLANES },
        { param: "servo_autotrim_rotation_limit", label: "autotrimLimit", unit: "°/s", step: 1, vehicleClasses: PLANES },
        { param: "tri_unarmed_servo", label: "tailServoDisarmed", vehicleClasses: COPTERS },
      ],
    },
  ],
};

export const inavMixerFields: FcPageSpec = {
  id: "inav-mixer-profile",
  title: "mixer",
  help: "mixerHelp",
  search: ["platform type", "airplane", "multirotor", "flaps", "vtol", "mixer switching", "transition"],
  groups: [
    { id: "platform", title: "platform", fields: [{ param: "platform_type", label: "platformType" }, { param: "has_flaps", label: "hasFlaps", vehicleClasses: PLANES }] },
    {
      id: "switching", title: "mixerSwitching", help: "mixerSwitchingHelp",
      fields: [
        { param: "mixer_automated_switch", label: "mixerSwitchByItself" }, { param: "mixer_switch_trans_timer", label: "mixerTransition", scale: 0.1, step: 0.1, unit: "s" },
        { param: "mixer_control_profile_linking", label: "mixerLinksControl" },
      ],
    },
  ],
};
