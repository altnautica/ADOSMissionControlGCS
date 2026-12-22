/**
 * @module fc/pages/px4-thermal
 * @description Correcting the sensors for temperature: what is corrected, the heat soak
 * that measures it, and the range each sensor was measured over.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { numbered } from "./fields";

const ThermalVisual = dynamic(() => import("@/components/fc/visuals/ThermalVisual").then((m) => m.ThermalVisual), { ssr: false });

const SENSORS = [
  { key: "A", title: "accelerometers", enable: "TC_A_ENABLE", run: "SYS_CAL_ACCEL", label: "accelerometer" },
  { key: "G", title: "gyroscopes", enable: "TC_G_ENABLE", run: "SYS_CAL_GYRO", label: "gyroscope" },
  { key: "B", title: "barometers", enable: "TC_B_ENABLE", run: "SYS_CAL_BARO", label: "barometer" },
] as const;

/** Only a sensor that has been calibrated carries an id, and a range worth showing. */
const range = (key: string, n: number): FcFieldSpec[] => ["TMIN", "TREF", "TMAX"].map((column) => ({
  param: `TC_${key}${n}_${column}`, unit: "°C", step: 1,
  showWhen: (v) => (v.get(`TC_${key}${n}_ID`) ?? 0) !== 0,
}));

export const thermalPage: FcPageSpec = {
  id: "px4-thermal",
  title: "thermal",
  help: "thermalHelp",
  visual: ThermalVisual,
  search: ["temperature", "heat soak", "gyro drift", "warm up"],
  groups: [
    { id: "enable", title: "temperatureCorrection", fields: SENSORS.map(({ enable, label }) => ({ param: enable, label })) },
    {
      id: "run", title: "measureNextPowerUp", help: "measureNextPowerUpHelp",
      fields: [
        ...SENSORS.map(({ run, label }): FcFieldSpec => ({ param: run, label, kind: "toggle" })),
        { param: "SYS_CAL_TMIN", label: "coldestStart", unit: "°C" }, { param: "SYS_CAL_TMAX", label: "warmestStart", unit: "°C" },
        { param: "SYS_CAL_TDEL", label: "requiredRise", unit: "°C" },
      ],
    },
    ...SENSORS.map(({ key, title }): FcGroupSpec => ({
      id: `range-${key}`, title,
      fields: numbered(0, 2, (n) => range(key, n)),
      table: {
        parse: /^TC_[AGB](?<row>\d)_(?<col>\w+)$/, row: "sensorN", offset: 1,
        columns: [{ col: "TMIN", label: "coldest" }, { col: "TREF", label: "reference" }, { col: "TMAX", label: "warmest" }],
      },
    })),
  ],
};
