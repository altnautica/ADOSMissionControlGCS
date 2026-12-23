/**
 * @module fc/pages/inav-nav
 * @description iNav's navigation settings: speeds, the return and landing, waypoints,
 * and a plane's launch.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavBatteryProfile } from "@/components/fc/workbench/ProfilePicker";
import { COPTERS, PLANES, degrees, metres, millis, percent, pulse, speed } from "./inav-units";
const ReturnVisual = dynamic(() => import("@/components/fc/visuals/ReturnVisual").then((m) => m.ReturnVisual), { ssr: false });

const seconds = (param: string, label: string): FcFieldSpec => ({ param, label, step: 1, unit: "s" });
const only = (field: FcFieldSpec, vehicleClasses: typeof PLANES): FcFieldSpec => ({ ...field, vehicleClasses });

export const inavNavPage: FcPageSpec = {
  id: "inav-nav-config",
  title: "navigation",
  help: "navigationHelp",
  visual: ReturnVisual,
  actions: INavBatteryProfile,
  search: ["rth", "return to home", "landing", "climb rate", "launch", "loiter", "waypoint"],
  groups: [
    {
      id: "speeds", title: "speeds",
      fields: [
        speed("nav_auto_speed", "autoSpeed"),
        speed("nav_max_auto_speed", "maxAutoSpeed"),
        only(speed("nav_manual_speed", "manualSpeed"), COPTERS),
        only(speed("nav_mc_auto_climb_rate", "autoClimb"), COPTERS),
        only(speed("nav_mc_manual_climb_rate", "manualClimb"), COPTERS),
        only(degrees("nav_mc_bank_angle", "maxLean"), COPTERS),
        only(pulse("nav_mc_hover_thr", "hoverThrottle"), COPTERS),
        only(speed("nav_fw_auto_climb_rate", "autoClimb"), PLANES),
        only(speed("nav_fw_manual_climb_rate", "manualClimb"), PLANES),
      ],
    },
    {
      id: "plane", title: "planeLimits", vehicleClasses: PLANES,
      fields: [
        degrees("nav_fw_bank_angle", "maxBank"), degrees("nav_fw_climb_angle", "climbAngle"), degrees("nav_fw_dive_angle", "diveAngle"), { param: "nav_fw_control_smoothness", label: "controlSmoothness", step: 1 },
        metres("nav_fw_loiter_radius", "loiterRadius"), { param: "fw_loiter_direction", label: "loiterDirection" },
        pulse("nav_fw_cruise_thr", "cruiseThrottle"), pulse("nav_fw_min_thr", "minThrottle"), pulse("nav_fw_max_thr", "maxThrottle"),
        { param: "nav_fw_pitch2thr", label: "pitchToThrottle", unit: "µs/°" },
      ],
    },
    {
      id: "return", title: "returnHome",
      fields: [
        metres("nav_rth_altitude", "returnHeight"),
        { param: "nav_rth_alt_mode", label: "returnHeightMode" },
        { param: "nav_rth_climb_first", label: "climbFirst" },
        metres("nav_rth_climb_first_stage_altitude", "firstClimbHeight"),
        metres("nav_rth_home_altitude", "homeHeight"),
        { param: "nav_rth_allow_landing", label: "landAtHome" },
        only({ param: "nav_rth_tail_first", label: "tailFirst" }, COPTERS),
        metres("nav_min_rth_distance", "minReturnDistance"),
        metres("nav_rth_abort_threshold", "abortDistance"),
        { param: "nav_rth_trackback_mode", label: "trackback" },
        { param: "nav_rth_trackback_distance", label: "trackbackDistance", unit: "m", step: 10 },
      ],
    },
    {
      id: "landing", title: "landing",
      fields: [
        speed("nav_land_maxalt_vspd", "descendHigh"), metres("nav_land_slowdown_maxalt", "slowFrom"),
        metres("nav_land_slowdown_minalt", "slowUntil"), speed("nav_land_minalt_vspd", "touchdownSpeed"),
        speed("nav_emerg_landing_speed", "emergencyDescent"), { param: "nav_disarm_on_landing", label: "disarmAfterLanding" },
        millis("nav_auto_disarm_delay", "disarmDelay"), { param: "nav_land_detect_sensitivity", label: "landingSensitivity" },
      ],
    },
    {
      id: "waypoints", title: "waypoints",
      fields: [
        metres("nav_wp_radius", "waypointRadius"), metres("nav_wp_enforce_altitude", "waypointHeight"),
        { param: "nav_wp_max_safe_distance", label: "firstWaypointLimit", unit: "m", step: 10 },
        { param: "nav_wp_mission_restart", label: "missionRestart" }, { param: "nav_wp_load_on_boot", label: "loadAtStart" },
        only({ param: "nav_mc_wp_slowdown", label: "slowAtWaypoints" }, COPTERS),
        only({ param: "nav_fw_wp_turn_smoothing", label: "smoothTurns" }, PLANES),
      ],
    },
    {
      id: "hold", title: "positionHold",
      fields: [
        { param: "nav_user_control_mode", label: "stickMode" }, seconds("nav_position_timeout", "positionTimeout"),
        { param: "pos_hold_deadband", label: "stickDeadband" }, only({ param: "nav_mc_althold_throttle", label: "holdThrottle" }, COPTERS),
        metres("nav_max_altitude", "maxHeight"), { param: "nav_extra_arming_safety", label: "armingSafety" },
      ],
    },
    {
      id: "launch", title: "launch", vehicleClasses: PLANES,
      fields: [pulse("nav_fw_launch_thr", "launchThrottle"), degrees("nav_fw_launch_climb_angle", "climbAngle"), millis("nav_fw_launch_motor_delay", "motorDelay"), millis("nav_fw_launch_spinup_time", "spinUp"), millis("nav_fw_launch_timeout", "timeLimit"), metres("nav_fw_launch_max_altitude", "launchHeight")],
      match: /^nav_fw_launch_/, strip: /^nav_fw_launch_/,
    },
    {
      id: "autoland", title: "autoland", vehicleClasses: PLANES,
      fields: [metres("nav_fw_land_approach_length", "approachLength"), degrees("nav_fw_land_dive_angle", "diveAngle"), metres("nav_fw_land_glide_alt", "glideHeight"), degrees("nav_fw_land_glide_pitch", "glidePitch"), metres("nav_fw_land_flare_alt", "flareHeight"), degrees("nav_fw_land_flare_pitch", "flarePitch"), speed("nav_fw_land_max_tailwind", "maxTailwind")],
    },
    { id: "soaring", title: "soaring", vehicleClasses: PLANES, fields: [{ param: "nav_fw_soaring_motor_stop", label: "motorOff" }, degrees("nav_fw_soaring_pitch_deadband", "pitchDeadband"), percent("nav_fw_alt_control_response", "heightResponse")] },
  ],
};
