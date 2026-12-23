/**
 * @module fc/pages/power
 * @description Battery monitoring and what happens as the pack runs down.
 * ArduPilot warns at volts or mAh, PX4 at a share of the capacity, Betaflight
 * at volts per cell. ArduPilot watches up to sixteen batteries, each with the
 * same settings; the page shows one of them at a time.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec, FcValues } from "@/components/fc/workbench/page-spec";
import { AP_BATTERIES } from "./ap-batteries";
import { labelled } from "./fields";
import { batteryOrder } from "./ordered";

const BatteryVisual = dynamic(() => import("@/components/fc/visuals/BatteryVisual").then((m) => m.BatteryVisual), { ssr: false });

const SOURCE = ["MONITOR", "CAPACITY"];
const LEVELS = ["LOW_VOLT", "LOW_MAH", "FS_LOW_ACT", "CRT_VOLT", "CRT_MAH", "FS_CRT_ACT"];

/** The names ArduPilot documents are long or turn the words round: "Battery critical capacity", "AMP offset". */
const LABELS: Readonly<Record<string, string | undefined>> = {
  FS_LOW_ACT: "lowBatteryAction", FS_CRT_ACT: "criticalBatteryAction", CRT_MAH: "criticalCapacity", AMP_OFFSET: "currentOffset",
};

/** Everything ArduPilot keeps about one battery. */
function battery(prefix: string): FcGroupSpec[] {
  const named = (stems: string[]): FcFieldSpec[] => stems.map((stem) => ({ param: `${prefix}_${stem}`, label: LABELS[stem] }));
  const group = (id: string, spec: Omit<FcGroupSpec, "id" | "firmware">): FcGroupSpec => ({ id: `${prefix}-${id}`, firmware: ["ardupilot"], ...spec });
  return [
    group("source", { title: "battery", help: "batterySourceHelp", fields: named(SOURCE) }),
    group("levels", {
      title: "batteryLevels", help: "batteryTriggersHelp",
      fields: [...named(LEVELS), { param: `${prefix}_LOW_TIMER`, label: "voltageLowFor" }, ...named(["FS_VOLTSRC"])],
    }),
    group("sensor", {
      title: "powerSensor", help: "powerSensorHelp",
      fields: [
        ...named(["VOLT_MULT", "AMP_PERVLT", "AMP_OFFSET"]),
        ...labelled({ [`${prefix}_VOLT_PIN`]: "voltagePin", [`${prefix}_CURR_PIN`]: "currentPin" }),
      ],
    }),
    group("arming", { title: "batteryArming", help: "batteryArmingHelp", fields: named(["ARM_VOLT", "ARM_MAH"]) }),
    group("more", { title: "batteryMore", match: new RegExp(`^${prefix}_`) }),
  ];
}

const share = (param: string): FcFieldSpec => ({ param, scale: 100, step: 1, unit: "%" });
/** Betaflight keeps cell voltages in hundredths of a volt. */
const cellVolts = (param: string, label: string): FcFieldSpec => ({ param, label, scale: 0.01, step: 0.01, unit: "V" });

/**
 * `voltageMeterSource_e` and `currentMeterSource_e`: the sensor on the board, and the estimate from throttle.
 * The estimate adds 21 hundredths of an ampere at full throttle per unit of its scale.
 */
const ADC = 1;
const VIRTUAL = 2;
const onBoardVolts = (v: FcValues) => v.get("BF_BATT_VOLTAGE_METER_SOURCE") === ADC;

export const powerPage: FcPageSpec = {
  id: "power",
  title: "power",
  help: "powerHelp",
  visual: BatteryVisual,
  search: ["voltage", "current sensor", "mah", "lipo", "low battery", "second battery"],
  problem: batteryOrder,
  groups: [
    ...AP_BATTERIES.flatMap(battery),

    {
      id: "px4-source", title: "battery", firmware: ["px4"],
      fields: ["SOURCE", "N_CELLS", "CAPACITY", "V_CHARGED", "V_EMPTY", "R_INTERNAL"].map((stem) => ({ param: `BAT1_${stem}` })),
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
    {
      id: "bf-voltage", title: "voltageSensor", help: "bfVoltageHelp", firmware: ["betaflight"],
      fields: [
        { param: "BF_BATT_VOLTAGE_METER_SOURCE", label: "measuredBy" },
        { param: "BF_VBAT_SCALE", label: "voltageScale", showWhen: onBoardVolts },
        { param: "BF_VBAT_DIVIDER", label: "voltageDivider", advanced: true, showWhen: onBoardVolts },
        { param: "BF_VBAT_MULTIPLIER", label: "voltageMultiplier", advanced: true, showWhen: onBoardVolts },
      ],
    },
    {
      id: "bf-current", title: "currentSensor", help: "bfCurrentHelp", firmware: ["betaflight"],
      fields: [
        { param: "BF_BATT_CURRENT_METER_SOURCE", label: "measuredBy" },
        { param: "BF_CURRENT_SCALE", label: "currentScale", scale: 0.1, step: 0.1, unit: "mV/A", showWhen: (v) => v.get("BF_BATT_CURRENT_METER_SOURCE") === ADC },
        { param: "BF_CURRENT_OFFSET", label: "currentOffset", unit: "mA", step: 10, showWhen: (v) => v.get("BF_BATT_CURRENT_METER_SOURCE") === ADC },
        { param: "BF_VIRTUAL_CURRENT_SCALE", label: "currentAtFull", scale: 0.21, step: 0.21, unit: "A", showWhen: (v) => v.get("BF_BATT_CURRENT_METER_SOURCE") === VIRTUAL },
        { param: "BF_VIRTUAL_CURRENT_OFFSET", label: "currentAtRest", scale: 0.01, step: 0.01, unit: "A", showWhen: (v) => v.get("BF_BATT_CURRENT_METER_SOURCE") === VIRTUAL },
      ],
    },
  ],
};

/** The page with the settings of one ArduPilot battery only. */
export const powerPageFor = (prefix: string): FcPageSpec => ({
  ...powerPage,
  groups: powerPage.groups.filter(({ id, firmware }) => !firmware?.includes("ardupilot") || id.startsWith(`${prefix}-`)),
});
