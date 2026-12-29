/**
 * @module fc/pages/outputs
 * @description Which output drives what, how far it may move and how it is signalled.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { fields, numbered, on } from "./fields";

const OutputsVisual = dynamic(() => import("@/components/fc/visuals/OutputsVisual").then((m) => m.OutputsVisual), { ssr: false });
const OutputTools = dynamic(() => import("@/components/fc/motors/OutputTools").then((m) => m.OutputTools), { ssr: false });
const Px4ActuatorTest = dynamic(() => import("@/components/fc/px4/Px4ActuatorTest").then((m) => m.Px4ActuatorTest), { ssr: false });

const AP_COLUMNS = ["FUNCTION", "MIN", "TRIM", "MAX", "REVERSED"];
/** -1 hands the pin to the vehicle as a general input or output: it has no travel. */
const GPIO = -1;
const LIMITS = ["MIN", "TRIM", "MAX"];

const servo = (n: number): FcFieldSpec[] => AP_COLUMNS.map((column) => ({
  param: `SERVO${n}_${column}`,
  ...(column === "FUNCTION" ? {} : { showWhen: (v) => v.get(`SERVO${n}_FUNCTION`) !== GPIO }),
}));

export const outputsPage: FcPageSpec = {
  id: "outputs",
  title: "outputs",
  help: "outputsHelp",
  visual: OutputsVisual,
  tools: OutputTools,
  search: ["servo", "motor test", "pwm", "dshot", "reverse", "timer group"],
  problem: (v) => Array.from({ length: 32 }, (_, i) => i + 1).flatMap((n) => {
    const params = LIMITS.map((limit) => `SERVO${n}_${limit}`);
    const [min, trim, max] = params.map((param) => v.get(param));
    if (min === undefined || trim === undefined || max === undefined || v.get(`SERVO${n}_FUNCTION`) === GPIO) return [];
    return min >= max || trim < min || trim > max ? [{ key: "outputLimits", values: { n }, params }] : [];
  }),
  groups: [
    {
      id: "signal", title: "outputSignal",
      fields: [
        ...on(["copter", "rover", "sub"], "MOT_PWM_TYPE"), ...on(["plane", "vtol"], "Q_M_PWM_TYPE"),
        ...fields("SERVO_RATE", "SERVO_DSHOT_RATE", "SERVO_32_ENABLE"),
      ],
    },
    {
      id: "outputs", title: "outputs", help: "outputTableHelp",
      fields: numbered(1, 16, servo),
      match: /^SERVO(1[7-9]|2\d|3[0-2])_(FUNCTION|MIN|TRIM|MAX|REVERSED)$/,
      table: {
        parse: /^SERVO(?<row>\d+)_(?<col>\w+)$/,
        row: "outputN",
        columns: [
          { col: "FUNCTION", label: "function", wide: true }, { col: "MIN", label: "minimum" }, { col: "TRIM", label: "trim" },
          { col: "MAX", label: "maximum" }, { col: "REVERSED", label: "reversed" },
        ],
      },
    },
  ],
};

/** PX4 names every output module's channels the same way under its own prefix. */
const bank = (id: string, title: string, prefix: string, channels: number, limits: { col: string; label: string }[]): FcGroupSpec => ({
  id, title, help: "actuatorLimitsHelp",
  fields: numbered(1, channels, (n) => [`${prefix}_FUNC${n}`, ...limits.map(({ col }) => `${prefix}_${col}${n}`)]),
  table: {
    parse: new RegExp(`^${prefix}_(?<col>[A-Z]+)(?<row>\\d+)$`),
    row: "outputN",
    columns: [{ col: "FUNC", label: "function", wide: true }, ...limits],
  },
});

const STOPPED = { col: "FAIL", label: "inFailsafe" };
const RANGE = [{ col: "MIN", label: "minimum" }, { col: "MAX", label: "maximum" }];
const PWM_LIMITS = [...RANGE, { col: "DIS", label: "whenDisarmed" }, STOPPED];

export const actuatorsPage: FcPageSpec = {
  id: "outputs",
  title: "actuators",
  help: "actuatorsHelp",
  visual: OutputsVisual,
  tools: Px4ActuatorTest,
  search: ["motor test", "pwm", "dshot", "esc", "aux", "main"],
  groups: [
    {
      id: "timers", title: "outputProtocol", help: "outputProtocolHelp",
      fields: ["MAIN", "AUX"].flatMap((name) => [0, 1, 2, 3].map((n): FcFieldSpec => ({ param: `PWM_${name}_TIM${n}`, label: `timer${name}${n}`, kind: "enum" }))),
    },
    bank("main", "mainOutputs", "PWM_MAIN", 16, PWM_LIMITS),
    bank("aux", "auxOutputs", "PWM_AUX", 8, PWM_LIMITS),
    // A CAN ESC stops rather than idles while disarmed.
    bank("can", "canEscs", "UAVCAN_EC", 8, [...RANGE, STOPPED]),
    { id: "can-bus", title: "canBus", help: "canBusHelp", fields: [{ param: "UAVCAN_ENABLE", label: "canDevices" }] },
    {
      id: "reverse", title: "reversedOutputs", help: "reversedOutputsHelp",
      fields: [
        { param: "PWM_MAIN_REV", label: "reversedMain" }, { param: "PWM_AUX_REV", label: "reversedAux" }, { param: "UAVCAN_EC_REV", label: "reversedCan" },
      ],
    },
  ],
};
