"use client";

/**
 * @module fc/visuals/FailsafeVisual
 * @description What the vehicle does when something fails, one path per
 * trigger: the event, when it counts as failed, and the action it ends in. A
 * trigger that is switched off reads as unprotected, not as absent.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ArrowRight, BatteryLow, Compass, Hexagon, Home, OctagonX, Pause, PlaneLanding, Radio, RadioTower, TriangleAlert, type LucideIcon } from "lucide-react";
import { useOptionName } from "./use-option-name";
import type { VehicleClass } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import type { FcValues, FcVisualProps } from "./types";
import { useVehicle } from "./use-vehicle";
import { firstOf, shown } from "./VisualFrame";

interface TriggerSpec {
  id: "radio" | "groundStation" | "batteryLow" | "batteryCritical" | "position" | "fence";
  icon: LucideIcon;
  /** Parameter names that hold the action, by firmware; the first present wins. */
  action: readonly string[];
  /** On or off lives elsewhere: these parameters, with the values that switch the trigger off. */
  enable?: Readonly<Record<string, readonly number[]>>;
  /** The levels it watches; with every one at 0 there is nothing to trigger on. */
  limits?: readonly string[];
  /** When it counts as failed: unit, decimals, and what one stored step is worth. */
  after?: readonly (readonly [name: string, unit: string, digits?: number, step?: number])[];
  /** Action values that switch the trigger off. Default: 0. */
  off?: Readonly<Record<string, readonly number[]>>;
  /** Vehicles on which action 0 still reports the event, where others do nothing. */
  zeroReports?: readonly VehicleClass[];
}

export const FAILSAFE_TRIGGERS: readonly TriggerSpec[] = [
  {
    id: "radio",
    icon: Radio,
    // A rover's FS_THR_ENABLE only switches it on; FS_ACTION says what follows.
    action: ["FS_ACTION", "FS_THR_ENABLE", "NAV_RCL_ACT", "FS_SHORT_ACTN", "failsafe_procedure", "BF_FS_PROCEDURE"],
    // THR_FAILSAFE 2 ignores the dead receiver and takes no action.
    enable: { THR_FAILSAFE: [0, 2], FS_THR_ENABLE: [0] },
    after: [["COM_RC_LOSS_T", "s", 1], ["FS_TIMEOUT", "s", 1], ["RC_FS_TIMEOUT", "s", 1], ["FS_THR_VALUE", "µs"], ["THR_FS_VALUE", "µs"], ["failsafe_delay", "s", 1, 0.1], ["BF_FS_DELAY", "s", 1, 0.1]],
    // 3 disables Plane's short action and is "none" on iNav; Betaflight has no off.
    off: { FS_SHORT_ACTN: [3], failsafe_procedure: [3], BF_FS_PROCEDURE: [], NAV_RCL_ACT: [] },
  },
  {
    id: "groundStation",
    icon: RadioTower,
    action: ["FS_ACTION", "NAV_DLL_ACT", "FS_LONG_ACTN", "FS_GCS_ENABLE"],
    enable: { FS_GCS_ENABL: [0], FS_GCS_ENABLE: [0] },
    after: [["COM_DL_LOSS_T", "s"], ["FS_LONG_TIMEOUT", "s"], ["FS_GCS_TIMEOUT", "s"]],
  },
  {
    id: "batteryLow",
    icon: BatteryLow,
    action: ["BATT_FS_LOW_ACT", "COM_LOW_BAT_ACT"],
    limits: ["BATT_LOW_VOLT", "BATT_LOW_MAH"],
    after: [["BATT_LOW_VOLT", "V", 1], ["BATT_LOW_MAH", "mAh"], ["BAT_LOW_THR", "%"]],
    // 0 still warns, on ArduPilot and on PX4.
    off: { BATT_FS_LOW_ACT: [], COM_LOW_BAT_ACT: [] },
  },
  {
    id: "batteryCritical",
    icon: BatteryLow,
    action: ["BATT_FS_CRT_ACT"],
    limits: ["BATT_CRT_VOLT", "BATT_CRT_MAH"],
    after: [["BATT_CRT_VOLT", "V", 1], ["BATT_CRT_MAH", "mAh"]],
    off: { BATT_FS_CRT_ACT: [] },
  },
  { id: "position", icon: Compass, action: ["FS_EKF_ACTION"], after: [["FS_EKF_THRESH", "", 1]], zeroReports: ["copter"] },
  // ArduPilot's 0 is "report only", PX4's is none.
  { id: "fence", icon: Hexagon, action: ["FENCE_ACTION", "GF_ACTION"], enable: { FENCE_ENABLE: [0] }, off: { FENCE_ACTION: [] } },
];

export type FailsafeOutcome = "return" | "land" | "stop" | "hold" | "warn";

const OUTCOME_ICON: Record<FailsafeOutcome, LucideIcon> = {
  return: Home,
  land: PlaneLanding,
  stop: OctagonX,
  hold: Pause,
  warn: TriangleAlert,
};

/** Reads the outcome from the firmware's own words for the option. */
export function outcomeOf(label: string): FailsafeOutcome {
  if (/rtl|rth|return|autoland/i.test(label)) return "return";
  if (/terminate|disarm|drop|parachute/i.test(label)) return "stop";
  if (/land/i.test(label)) return "land";
  if (/hold|brake|loiter|circle|glide|fbw/i.test(label)) return "hold";
  return "warn";
}

export interface FailsafeRow {
  id: TriggerSpec["id"];
  icon: LucideIcon;
  /** The parameter that decides the action. */
  param: string;
  value: number;
  off: boolean;
  after: string | null;
}

export function failsafeRows(values: FcValues, vehicleClass: string | null): FailsafeRow[] {
  return FAILSAFE_TRIGGERS.flatMap((trigger) => {
    const action = firstOf(values, ...trigger.action);
    if (!action) return [];
    const switchedOff = Object.entries(trigger.enable ?? {}).some(([name, offs]) => offs.includes(values.get(name) ?? NaN));
    // ArduPilot ends a low voltage in a failsafe only after a wait, and never with a wait of 0.
    const level = (name: string) => (name.endsWith("_VOLT") && values.get("BATT_LOW_TIMER") === 0 ? 0 : values.get(name));
    const limits = trigger.limits?.map(level).filter((v) => v !== undefined) ?? [];
    const unlimited = limits.length > 0 && limits.every((v) => v <= 0);
    const offValues = trigger.zeroReports?.some((c) => c === vehicleClass) ? [] : trigger.off?.[action.name] ?? [0];
    const after = trigger.after?.find(([name]) => (level(name) ?? 0) > 0);
    const raw = after && values.get(after[0]);
    return [{
      id: trigger.id,
      icon: trigger.icon,
      param: action.name,
      value: action.value,
      off: switchedOff || unlimited || offValues.includes(action.value),
      // PX4 stores a share of the pack, 0 to 1.
      after: after ? shown(raw! * (after[3] ?? (after[1] === "%" ? 100 : 1)), after[1], after[2] ?? 0) : null,
    }];
  });
}

export function FailsafeVisual({ values, dirty }: FcVisualProps) {
  const t = useTranslations("fcVisuals.failsafe");
  const optionName = useOptionName();
  const rows = failsafeRows(values, useVehicle().vehicleClass);
  if (rows.length === 0) return <p className="m-auto text-xs text-text-tertiary">{t("none")}</p>;
  return (
    <ul data-list aria-label={t("label")} className="flex flex-col gap-1.5">
      {rows.map((row) => {
        const label = optionName(row.param, row.value);
        const outcome = outcomeOf(label);
        const Outcome = row.off ? TriangleAlert : OUTCOME_ICON[outcome];
        const Trigger = row.icon;
        return (
          <li
            key={row.id}
            data-trigger={row.id}
            data-off={row.off || undefined}
            className={cn(
              "grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.2fr)] items-center gap-2 rounded-lg border px-3 py-1.5",
              dirty.has(row.param) ? "border-accent-primary" : "border-border-default",
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Trigger size={16} className="shrink-0 text-text-tertiary" aria-hidden />
              <span className="min-w-0">
                <span className="block truncate text-xs text-text-primary">{t(`trigger.${row.id}`)}</span>
                {row.after && (row.id === "position"
                  ? <span className="block text-balance text-2xs text-text-tertiary">{t("errorAbove", { value: row.after })}</span>
                  : <span className="block font-mono text-2xs text-text-tertiary">{row.after}</span>)}
              </span>
            </span>
            <ArrowRight size={14} className={cn("shrink-0", row.off ? "text-text-tertiary/40" : "text-text-tertiary")} aria-hidden />
            <span className={cn("flex min-w-0 items-center gap-2 text-xs", row.off ? "text-status-warning" : outcome === "stop" ? "text-status-error" : "text-text-primary")}>
              <Outcome size={16} className="shrink-0" aria-hidden />
              <span className="line-clamp-4" title={label}>{row.off ? t("off") : label}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
