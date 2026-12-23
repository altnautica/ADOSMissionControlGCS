/**
 * @module fc/pages/inav-failsafe
 * @description iNav's failsafe settings: when it triggers, what it does, and
 * what changes close to home or during a mission. Times are stored in tenths
 * of a second, distances in centimetres and angles in tenths of a degree.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavBatteryProfile } from "@/components/fc/workbench/ProfilePicker";
import type { VehicleClass } from "@/lib/protocol/types";

const FailsafeVisual = dynamic(() => import("@/components/fc/visuals/FailsafeVisual").then((m) => m.FailsafeVisual), { ssr: false });

const PLANES: VehicleClass[] = ["plane", "vtol"];

const tenths = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.1, step: 0.1, unit: "s" });

export const inavFailsafePage: FcPageSpec = {
  id: "inav-failsafe",
  title: "failsafe",
  help: "failsafeHelp",
  visual: FailsafeVisual,
  actions: INavBatteryProfile,
  search: ["signal loss", "return to home", "rth", "link lost"],
  groups: [
    {
      id: "action", title: "failsafeAction",
      fields: [
        { param: "failsafe_procedure", label: "failsafeProcedure" },
        { param: "failsafe_throttle", label: "landingThrottle", unit: "µs", step: 10 },
        tenths("failsafe_off_delay", "motorsOffDelay"),
        { param: "failsafe_fw_roll_angle", label: "landingRoll", scale: 0.1, step: 1, unit: "°", vehicleClasses: PLANES },
        { param: "failsafe_fw_pitch_angle", label: "landingPitch", scale: 0.1, step: 1, unit: "°", vehicleClasses: PLANES },
        { param: "failsafe_fw_yaw_rate", label: "landingYawRate", unit: "°/s", vehicleClasses: PLANES },
      ],
    },
    {
      id: "trigger", title: "failsafeTrigger", help: "failsafeTriggerHelp",
      fields: [
        tenths("failsafe_delay", "signalLossDelay"),
        tenths("failsafe_recovery_delay", "recoveryDelay"),
        { param: "failsafe_stick_threshold", label: "stickThreshold", unit: "µs" },
        tenths("failsafe_throttle_low_delay", "throttleLowDelay"),
      ],
    },
    {
      id: "near-home", title: "nearHome", help: "nearHomeHelp",
      fields: [
        { param: "failsafe_min_distance", label: "nearHomeDistance", scale: 0.01, step: 1, unit: "m" },
        { param: "failsafe_min_distance_procedure", label: "nearHomeProcedure" },
      ],
    },
    {
      id: "mission", title: "duringMission", help: "duringMissionHelp",
      fields: [
        { param: "failsafe_mission_delay", label: "missionDelay", unit: "s" },
        { param: "failsafe_gps_fix_estimation_delay", label: "gpsEstimationDelay", unit: "s" },
      ],
    },
    {
      id: "lights", title: "failsafeLights",
      fields: [
        { param: "failsafe_lights", label: "failsafeLights" },
        { param: "failsafe_lights_flash_period", label: "flashPeriod", unit: "ms", showWhen: (v) => v.get("failsafe_lights") !== 0 },
        { param: "failsafe_lights_flash_on_time", label: "flashOnTime", unit: "ms", showWhen: (v) => v.get("failsafe_lights") !== 0 },
      ],
    },
  ],
};
