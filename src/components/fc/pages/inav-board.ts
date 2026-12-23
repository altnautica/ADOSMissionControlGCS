/**
 * @module fc/pages/inav-board
 * @description How iNav's board sits in the craft, which sensors it looks for
 * and how fast its control loop runs. Most of it is read when the board starts.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { tenthDegrees } from "./inav-units";
const AttitudeVisual = dynamic(() => import("@/components/fc/visuals/AttitudeVisual").then((m) => m.AttitudeVisual), { ssr: false });

const NONE = 0;
/** Only for a sensor that is not switched off. */
const withSensor = (hardware: string, field: FcFieldSpec): FcFieldSpec => ({ ...field, advanced: true, showWhen: (v) => v.get(hardware) !== NONE });

export const inavBoardPage: FcPageSpec = {
  id: "inav-board",
  title: "boardAndSensors",
  help: "boardAndSensorsHelp",
  visual: AttitudeVisual,
  search: ["board orientation", "rotation", "mounting", "compass", "magnetometer", "barometer", "rangefinder", "optical flow", "pitot", "loop time", "declination"],
  groups: [
    {
      id: "board", title: "boardAlignment", help: "boardAlignmentHelp",
      fields: [tenthDegrees("align_board_roll", "rollAngle"), tenthDegrees("align_board_pitch", "pitchAngle"), tenthDegrees("align_board_yaw", "yawAngle")],
    },
    {
      id: "compass", title: "compass", help: "inavCompassHelp",
      fields: [
        { param: "mag_hardware", label: "compassModel" }, { param: "align_mag", label: "compassTurned" },
        tenthDegrees("align_mag_roll", "rollAngle"), tenthDegrees("align_mag_pitch", "pitchAngle"), tenthDegrees("align_mag_yaw", "yawAngle"),
        { param: "inav_auto_mag_decl", label: "declinationByGps", advanced: true },
        { param: "mag_declination", label: "declination", advanced: true, showWhen: (v) => v.get("inav_auto_mag_decl") === 0 },
      ],
    },
    {
      id: "sensors", title: "sensorHardware", help: "sensorHardwareHelp",
      fields: [
        { param: "acc_hardware", label: "accelerometer" }, { param: "baro_hardware", label: "barometer" }, { param: "pitot_hardware", label: "airspeedSensor" },
        { param: "rangefinder_hardware", label: "rangefinder" }, { param: "opflow_hardware", label: "opticalFlow" },
        withSensor("rangefinder_hardware", { param: "rangefinder_median_filter", label: "rangefinderFilter" }),
        withSensor("opflow_hardware", { param: "align_opflow", label: "opticalFlowTurned" }), withSensor("opflow_hardware", { param: "opflow_scale", label: "opticalFlowScale", step: 0.1 }),
        withSensor("pitot_hardware", { param: "pitot_scale", label: "airspeedScale", step: 0.01 }),
      ],
    },
    {
      id: "loop", title: "loopRates",
      fields: [
        { param: "looptime", label: "loopTime", unit: "µs", step: 125 },
        { param: "gyro_to_use", label: "gyroUsed", advanced: true, valueLabels: { 0: "firstGyro", 1: "secondGyro", 2: "bothGyros" } }, { param: "i2c_speed", label: "i2cSpeed", advanced: true },
      ],
    },
  ],
};
