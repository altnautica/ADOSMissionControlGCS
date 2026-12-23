"use client";

/**
 * @module fc/betaflight/FeatureSwitches
 * @description A switch per Betaflight feature and per beeper sound. Both are bits of one
 * mask, so nothing can be switched until the vehicle's mask is known.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { FcToolsProps } from "@/components/fc/workbench/page-spec";
import { BF_BEEPS, BF_FEATURES, BF_MOTOR_BEEPS } from "@/lib/protocol/param-metadata/bf-virtual";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { MaskCard } from "./MaskCard";


/** `FEATURE_DYNAMIC_FILTER`: gone since Betaflight 4.3, MSP API 1.44. */
const DYNAMIC_FILTER = 29;

export function FeatureSwitches({ values, set, settledAt }: FcToolsProps) {
  const t = useTranslations("fcTables");
  const api = useDroneManager(selectSelectedProtocol)?.getVehicleInfo()?.mspApiVersion;
  const old = api !== undefined && (api.major < 1 || (api.major === 1 && api.minor < 44));
  return (
    <div className="flex flex-col gap-3">
      <MaskCard title={t("features")} param="BF_FEATURE_MASK" bits={old ? BF_FEATURES : { ...BF_FEATURES, [DYNAMIC_FILTER]: "" }} values={values} set={set} settledAt={settledAt} />
      {/* A set bit mutes the sound. */}
      <MaskCard title={t("beeper")} param="BF_BEEPER_DISABLED_MASK" bits={BF_BEEPS} inverted values={values} set={set} settledAt={settledAt} />
      <MaskCard title={t("motorBeeper")} param="BF_BEEPER_DSHOT_CONDITIONS_MASK" bits={BF_MOTOR_BEEPS} inverted values={values} set={set} settledAt={settledAt} />
    </div>
  );
}
