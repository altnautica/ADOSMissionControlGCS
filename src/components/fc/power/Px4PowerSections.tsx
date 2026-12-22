"use client";

/**
 * @module fc/power/Px4PowerSections
 * @description PX4 battery setup and battery failsafe. PX4's battery model is
 * not ArduPilot's: the monitor source is BAT1_SOURCE (-1 disabled, 0 power
 * module, 1 external, 2 ESCs), the failsafe thresholds are remaining-charge
 * fractions (BAT_LOW_THR 0.15 = 15 % left), and a single COM_LOW_BAT_ACT
 * decides the action. Params are addressed by the canonical names the PX4
 * handler maps (BATT_MONITOR is BAT1_SOURCE, BATT_LOW_VOLT is BAT_LOW_THR).
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { ParamFields } from "../shared/use-param-fields";
import { Battery, Zap, ShieldAlert } from "lucide-react";
import { FcSection } from "@/components/fc/shared/FcSection";

/** Present on every PX4 build. */
export const PX4_POWER_PARAMS = [
  "BATT_MONITOR", "BATT_CAPACITY", "BAT1_N_CELLS", "BAT1_R_INTERNAL",
  "BATT_LOW_VOLT", "BATT_CRT_VOLT", "BAT_EMERGEN_THR", "BATT_FS_LOW_ACT",
];

/** Analog power-module calibration; only on builds with the analog battery driver. */
export const PX4_OPTIONAL_POWER_PARAMS = ["BATT_VOLT_MULT", "BATT_AMP_PERVLT", "BATT_AMP_OFFSET"];

/** Remaining-charge thresholds, low to emergency. */
const THRESHOLDS = [
  { name: "BATT_LOW_VOLT", text: "Low Threshold", min: "0.12" },
  { name: "BATT_CRT_VOLT", text: "Critical Threshold", min: "0.05" },
  { name: "BAT_EMERGEN_THR", text: "Emergency Threshold", min: "0.03" },
] as const;

export function Px4PowerSections({
  params, fields,
}: {
  params: Map<string, number>;
  fields: ParamFields;
}) {
  const tr = useTranslations("fcPanels.px4PowerSections");
  const { number, choice } = fields;
  const hasAnalog = PX4_OPTIONAL_POWER_PARAMS.some((n) => params.has(n));

  return (
    <>
      <FcSection icon={<Battery size={14} />} title={tr("batterySettings")}>
        {choice("BATT_MONITOR", tr("battery1Source"), { star: true })}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {number("BATT_CAPACITY", tr("capacity"), { star: true, step: 50, min: -1, unit: "mAh" })}
          {choice("BAT1_N_CELLS", tr("cellCount"), { star: true })}
          {number("BAT1_R_INTERNAL", tr("internalResistance"), { star: true, step: 0.001, min: -1, max: 0.2, unit: "Ω" })}
        </div>
        <p className="text-[10px] text-text-tertiary">{tr("capacity1MeansUnknownInternal")}</p>
      </FcSection>

      {hasAnalog && (
        <FcSection icon={<Zap size={14} />} title={tr("powerModuleCalibration")}>
          {number("BATT_VOLT_MULT", tr("voltageDivider"), { step: 0.01 })}
          {number("BATT_AMP_PERVLT", tr("ampsPerVolt"), { step: 0.1, unit: "A/V" })}
          {number("BATT_AMP_OFFSET", tr("currentSensorZeroOffset"), { step: 0.001, unit: "V" })}
        </FcSection>
      )}

      <FcSection icon={<ShieldAlert size={14} />} title={tr("batteryFailsafe")}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {THRESHOLDS.map((t) => number(t.name, t.text, { star: true, step: 0.01, min: t.min, max: 0.5, unit: "fraction" }))}
        </div>
        <p className="text-[10px] text-text-tertiary">
          Thresholds are the fraction of charge remaining (0.15 = 15 % left), not volts.
        </p>
        {choice("BATT_FS_LOW_ACT", tr("batteryFailsafeAction"), { star: true })}
      </FcSection>
    </>
  );
}
