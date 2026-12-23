/**
 * @module fc/pages/ap-motors
 * @description From throttle to thrust: idle, hover, the thrust curve and how the output
 * makes up for a falling battery.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcGroupSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { fields } from "./field-labels";
import { ordered } from "./ordered";

const ThrustCurveVisual = dynamic(() => import("@/components/fc/visuals/CurveVisual").then((m) => m.ThrustCurveVisual), { ssr: false });

/** `elsewhere` matches the names another page of the same vehicle has. */
function motors(id: string, vehicleClasses: VehicleClass[], prefix: string, elsewhere?: RegExp): FcGroupSpec[] {
  const named = (...stems: string[]) => fields(...stems.map((stem) => `${prefix}_${stem}`).filter((param) => !elsewhere?.test(param)))
    // Stored from 0 to 1; the drawing beside them counts percent.
    .map((field) => (/_(SPIN_(ARM|MIN|MAX)|THST_HOVER)$/.test(field.param) ? { ...field, scale: 100, step: 1, unit: "%" } : field));
  return [
    { id: `${id}-spin`, title: "motorSpin", help: "motorSpinHelp", vehicleClasses, fields: named("SPIN_ARM", "SPIN_MIN", "SPIN_MAX", "THST_HOVER", "HOVER_LEARN") },
    { id: `${id}-curve`, title: "thrustCurve", help: "thrustCurveHelp", vehicleClasses, fields: named("THST_EXPO", "BAT_VOLT_MAX", "BAT_VOLT_MIN", "BAT_CURR_MAX", "BAT_IDX") },
    { id: `${id}-signal`, title: "escSignal", vehicleClasses, fields: named("PWM_TYPE", "PWM_MIN", "PWM_MAX") },
    { id: `${id}-timing`, title: "motorTiming", vehicleClasses, match: new RegExp(`^${prefix}_(SPOOL|SLEW|IDLE|SAFE)_`) },
    { id: `${id}-more`, title: "motorMore", vehicleClasses, match: new RegExp(`${elsewhere ? `(?!${elsewhere.source})` : ""}^${prefix}_`) },
  ];
}

export const motorsPage: FcPageSpec = {
  id: "ap-motors",
  title: "motorThrust",
  help: "motorThrustHelp",
  visual: ThrustCurveVisual,
  search: ["hover throttle", "spin min", "thrust expo", "battery compensation", "esc"],
  problem: ordered(["MOT", "Q_M"].flatMap((prefix) => [
    { below: `${prefix}_SPIN_ARM`, above: `${prefix}_SPIN_MIN`, says: "spinArmBelowMin" },
    { below: `${prefix}_SPIN_MIN`, above: `${prefix}_SPIN_MAX`, strict: true, says: "spinMinBelowMax" },
  ])),
  groups: [
    ...motors("copter", ["copter"], "MOT"),
    ...motors("vtol", ["plane", "vtol"], "Q_M"),
    // A sub's thruster directions and coupling are on its own page, its signal type with the outputs.
    ...motors("sub", ["sub"], "MOT", /^MOT_(\d+_DIRECTION|FV_CPLNG_K|PWM_TYPE)$/),
  ],
};
