/**
 * @module fc/pages/power
 * @description Battery monitoring and what happens as the pack runs down.
 * ArduPilot warns at volts or mAh, PX4 at a share of the capacity, Betaflight
 * at volts per cell.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { batteryOrder } from "./ordered";

const BatteryVisual = dynamic(() => import("@/components/fc/visuals/BatteryVisual").then((m) => m.BatteryVisual), { ssr: false });

const named = (prefix: string, stems: string[]): FcFieldSpec[] => stems.map((stem) => ({ param: `${prefix}_${stem}` }));

const SOURCE = ["MONITOR", "CAPACITY"];
const sensor = (prefix: string): FcFieldSpec[] => [
  ...named(prefix, ["VOLT_MULT", "AMP_PERVLT", "AMP_OFFSET"]),
  { param: `${prefix}_VOLT_PIN`, label: "voltagePin" },
  { param: `${prefix}_CURR_PIN`, label: "currentPin" },
];
const LEVELS = ["LOW_VOLT", "LOW_MAH", "FS_LOW_ACT", "CRT_VOLT", "CRT_MAH", "FS_CRT_ACT", "LOW_TIMER", "FS_VOLTSRC"];

const share = (param: string): FcFieldSpec => ({ param, scale: 100, step: 1, unit: "%" });
/** Betaflight keeps cell voltages in hundredths of a volt. */
const cellVolts = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.01, step: 0.01, unit: "V" });

export const powerPage: FcPageSpec = {
  id: "power",
  title: "power",
  help: "powerHelp",
  visual: BatteryVisual,
  search: ["voltage", "current sensor", "mah", "lipo", "low battery"],
  problem: batteryOrder,
  groups: [
    { id: "source", title: "battery", firmware: ["ardupilot"], fields: named("BATT", SOURCE) },
    { id: "levels", title: "batteryLevels", help: "batteryLevelsHelp", firmware: ["ardupilot"], fields: named("BATT", LEVELS) },
    { id: "sensor", title: "powerSensor", help: "powerSensorHelp", firmware: ["ardupilot"], fields: sensor("BATT") },
    { id: "arming", title: "batteryArming", help: "batteryArmingHelp", firmware: ["ardupilot"], fields: named("BATT", ["ARM_VOLT", "ARM_MAH"]) },
    { id: "more", title: "batteryMore", firmware: ["ardupilot"], match: /^BATT_/ },
    { id: "second", title: "battery2", firmware: ["ardupilot"], fields: [...named("BATT2", [...SOURCE, ...LEVELS]), ...sensor("BATT2")] },

    {
      id: "px4-source", title: "battery", firmware: ["px4"],
      fields: named("BAT1", ["SOURCE", "N_CELLS", "CAPACITY", "V_CHARGED", "V_EMPTY", "R_INTERNAL"]),
    },
    {
      id: "px4-levels", title: "batteryLevels", help: "batteryLevelsShareHelp", firmware: ["px4"],
      fields: [share("BAT_LOW_THR"), share("BAT_CRIT_THR"), share("BAT_EMERGEN_THR"), { param: "COM_LOW_BAT_ACT" }, { param: "BAT_AVRG_CURRENT" }],
    },
    {
      id: "px4-sensor", title: "powerSensor", help: "powerSensorHelp", firmware: ["px4"],
      fields: [
        { param: "BAT1_V_DIV", label: "voltageDivider" },
        { param: "BAT1_A_PER_V", label: "ampsPerVolt", unit: "A/V" },
        { param: "BAT_V_OFFS_CURR", label: "currentOffset", unit: "V" },
      ],
    },
    { id: "px4-second", title: "battery2", firmware: ["px4"], match: /^BAT2_/ },

    {
      id: "bf-cells", title: "batteryLevels", help: "batteryCellsHelp", firmware: ["betaflight"],
      fields: [
        cellVolts("BF_BATT_MAX_CELL", "cellFull"),
        cellVolts("BF_BATT_WARNING_CELL", "cellWarning"),
        cellVolts("BF_BATT_MIN_CELL", "cellEmpty"),
        { param: "BF_BATT_CAPACITY", label: "batteryCapacity", unit: "mAh", step: 50 },
      ],
    },
  ],
};
