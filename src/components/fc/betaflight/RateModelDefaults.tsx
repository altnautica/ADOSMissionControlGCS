"use client";

/**
 * @module fc/betaflight/RateModelDefaults
 * @description Another rate model reads the same stored numbers as something
 * else: an RC rate of 1.00 becomes 1000 degrees a second. When the model is
 * changed this offers the usual starting values of the new one.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { BF_VIRTUAL_METADATA } from "@/lib/protocol/param-metadata/bf-virtual";

/**
 * Stored rate, super rate and expo by `rates_type`: the firmware's own defaults
 * for ACTUAL, and for the others the values their models are known by.
 */
const DEFAULTS: Readonly<Record<number, { rate: number; super: number; expo: number }>> = {
  0: { rate: 100, super: 70, expo: 0 },
  1: { rate: 37, super: 80, expo: 50 },
  2: { rate: 100, super: 70, expo: 0 },
  3: { rate: 7, super: 67, expo: 0 },
  4: { rate: 100, super: 67, expo: 0 },
};
const AXES = [
  { rate: "BF_RC_RATE", super: "BF_ROLL_RATE", expo: "BF_RC_EXPO" },
  { rate: "BF_RC_PITCH_RATE", super: "BF_PITCH_RATE", expo: "BF_RC_PITCH_EXPO" },
  { rate: "BF_RC_YAW_RATE", super: "BF_YAW_RATE", expo: "BF_RC_YAW_EXPO" },
] as const;

export function RateModelDefaults({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const model = values.get("BF_RATES_TYPE");
  /** The model the question was answered for; asked again for the next one. */
  const [answered, setAnswered] = useState<number | null>(null);
  const changed = dirty.has("BF_RATES_TYPE") ? model : undefined;
  if (changed === undefined && answered !== null) setAnswered(null);
  const defaults = changed === undefined ? undefined : DEFAULTS[changed];
  if (!defaults || changed === undefined) return null;
  const name = BF_VIRTUAL_METADATA.get("BF_RATES_TYPE")?.values?.get(changed) ?? String(changed);
  return (
    <ConfirmDialog
      open={answered !== changed}
      title={t("rateDefaultsTitle", { name })}
      message={t("rateDefaultsText", { name })}
      confirmLabel={t("rateDefaultsUse")}
      cancelLabel={t("rateDefaultsKeep")}
      onCancel={() => setAnswered(changed)}
      onConfirm={() => {
        for (const axis of AXES) {
          for (const key of ["rate", "super", "expo"] as const) if (values.has(axis[key])) set(axis[key], defaults[key]);
        }
        setAnswered(changed);
      }}
    />
  );
}
