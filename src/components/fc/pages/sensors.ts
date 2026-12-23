/**
 * @module fc/pages/sensors
 * @description What the vehicle senses with: rangefinders, optical flow, compasses, the
 * barometer, and which way the flight controller itself is mounted.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { fields, labelled } from "./fields";

const RangeVisual = dynamic(() => import("@/components/fc/visuals/RangeVisual").then((m) => m.RangeVisual), { ssr: false });

/** ArduPilot numbers the tenth rangefinder A. */
const RANGEFINDERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "A"];

const rangefinder = (n: string): FcFieldSpec[] => ["TYPE", "MIN", "MAX", "ORIENT", "PIN", "ADDR", "SCALING", "OFFSET", "GNDCLR"].map((column) => ({
  param: `RNGFND${n}_${column}`,
  ...(column === "TYPE" ? {} : { showWhen: (v) => (v.get(`RNGFND${n}_TYPE`) ?? 0) !== 0 }),
}));

/** Every fitted rangefinder and one empty row to add the next. */
const rangefindersUsed = (v: FcValues) =>
  RANGEFINDERS.reduce((last, n, i) => ((v.get(`RNGFND${n}_TYPE`) ?? 0) !== 0 ? i + 1 : last), 0) + 1;

const flows = (v: FcValues) => (v.get("FLOW_TYPE") ?? 0) !== 0;

export const sensorsPage: FcPageSpec = {
  id: "sensors",
  title: "sensors",
  help: "sensorsHelp",
  visual: RangeVisual,
  search: ["rangefinder", "lidar", "optical flow", "compass", "barometer", "board orientation"],
  groups: [
    { id: "mounting", title: "mounting", help: "mountingHelp", firmware: ["ardupilot", "other"], fields: fields("AHRS_ORIENTATION", "AHRS_TRIM_X", "AHRS_TRIM_Y") },
    {
      id: "compass", title: "compass", help: "compassHelp", firmware: ["ardupilot", "other"],
      fields: [
        ...fields("COMPASS_ENABLE", "COMPASS_USE", "COMPASS_USE2", "COMPASS_USE3", "COMPASS_AUTODEC", "COMPASS_LEARN"),
        ...labelled({
          COMPASS_EXTERNAL: "compass1Place", COMPASS_ORIENT: "compass1Turned", COMPASS_EXTERN2: "compass2Place", COMPASS_ORIENT2: "compass2Turned",
          COMPASS_EXTERN3: "compass3Place", COMPASS_ORIENT3: "compass3Turned",
        }),
      ],
    },
    { id: "baro", title: "barometer", firmware: ["ardupilot", "other"], fields: fields("BARO_PRIMARY", "BARO1_GND_PRESS", "BARO_GND_TEMP", "BARO_PROBE_EXT") },
    {
      id: "flow", title: "opticalFlow", help: "opticalFlowHelp", firmware: ["ardupilot", "other"],
      fields: [
        { param: "FLOW_TYPE" },
        { param: "FLOW_ORIENT_YAW", scale: 0.01, step: 0.1, unit: "°", showWhen: flows },
        ...["FLOW_FXSCALER", "FLOW_FYSCALER", "FLOW_POS_X", "FLOW_POS_Y", "FLOW_POS_Z"].map((param): FcFieldSpec => ({ param, showWhen: flows })),
      ],
    },
    {
      id: "rangefinders", title: "rangefinders", help: "rangefindersHelp", firmware: ["ardupilot", "other"],
      fields: RANGEFINDERS.flatMap(rangefinder),
      table: {
        parse: /^RNGFND(?<row>[1-9A])_(?<col>\w+)$/, row: "rangefinderN", rows: rangefindersUsed,
        columns: [
          { col: "TYPE", label: "sensorModel" }, { col: "MIN", label: "minimum" }, { col: "MAX", label: "maximum" },
          { col: "ORIENT", label: "pointing" }, { col: "PIN", label: "analogPin" }, { col: "ADDR", label: "busAddress" },
          { col: "SCALING", label: "rangeScaling" }, { col: "OFFSET", label: "rangeOffset" }, { col: "GNDCLR", label: "readsOnGround" },
        ],
      },
    },

    { id: "px4-mounting", title: "mounting", help: "mountingHelp", firmware: ["px4"], fields: fields("SENS_BOARD_ROT", "SENS_BOARD_X_OFF", "SENS_BOARD_Y_OFF", "SENS_BOARD_Z_OFF") },
    {
      id: "px4-range", title: "rangefinders", help: "driversHelp", firmware: ["px4"],
      fields: [
        { param: "SENS_EN_LL40LS", label: "lidarLite" }, { param: "SENS_EN_SF1XX", label: "lightWare" }, { param: "SENS_EN_MB12XX", label: "maxBotix" },
        ...fields("EKF2_RNG_CTRL", "EKF2_RNG_A_HMAX", "EKF2_MIN_RNG", "EKF2_RNG_NOISE"),
      ],
    },
    { id: "px4-compass", title: "compass", firmware: ["px4"], fields: [...fields("SYS_HAS_MAG", "SENS_MAG_MODE", "SENS_MAG_AUTOCAL", "SENS_MAG_AUTOROT"), { param: "SENS_MAG_SIDES", kind: "enum" }] },
    { id: "px4-baro", title: "barometer", firmware: ["px4"], fields: fields("SYS_HAS_BARO", "SENS_BARO_QNH", "SENS_BARO_RATE") },
    { id: "px4-flow", title: "opticalFlow", help: "opticalFlowHelp", firmware: ["px4"], match: /^SENS_FLOW_/ },
    {
      id: "px4-airspeed", title: "airspeedSensor", help: "px4AirspeedHelp", firmware: ["px4"], vehicleClasses: ["plane", "vtol"],
      fields: labelled({
        SYS_HAS_NUM_ASPD: "airspeedFitted", ASPD_PRIMARY: "airspeedSource", ASPD_SCALE_APPLY: "airspeedScaleApply",
        SENS_DPRES_OFF: "pressureZero", SENS_DPRES_REV: "tubesSwapped", SENS_DPRES_ANSC: "pressureScale",
      }),
    },
    {
      id: "px4-airspeed-checks", title: "airspeedChecks", help: "airspeedChecksHelp", firmware: ["px4"], vehicleClasses: ["plane", "vtol"],
      fields: labelled({
        ASPD_DO_CHECKS: "airspeedChecks", ASPD_FALLBACK: "airspeedInstead", ASPD_FS_INNOV: "airspeedMismatch", ASPD_FS_INTEG: "airspeedMismatchSum",
        ASPD_FS_T_STOP: "airspeedStopAfter", ASPD_FS_T_START: "airspeedUseAgain",
      }),
    },
    { id: "px4-airspeed-more", title: "airspeedMore", firmware: ["px4"], vehicleClasses: ["plane", "vtol"], match: /^ASPD_/ },
  ],
};
