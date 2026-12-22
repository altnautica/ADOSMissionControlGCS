"use client";

/**
 * @module fc/betaflight/FeatureSwitches
 * @description A switch per Betaflight feature and per beeper sound. Both are bits of one
 * mask, so nothing can be switched until the vehicle's mask is known.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { BF_BEEPS, BF_FEATURES } from "@/lib/protocol/param-metadata/bf-virtual";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";


/** `FEATURE_DYNAMIC_FILTER`: gone since Betaflight 4.3, MSP API 1.44. */
const DYNAMIC_FILTER = 29;

export function FeatureSwitches({ values, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const api = useDroneManager(selectSelectedProtocol)?.getVehicleInfo()?.mspApiVersion;
  const old = api !== undefined && (api.major < 1 || (api.major === 1 && api.minor < 44));
  return (
    <div className="flex flex-col gap-3">
      <MaskCard title={t("features")} param="BF_FEATURE_MASK" bits={old ? BF_FEATURES : { ...BF_FEATURES, [DYNAMIC_FILTER]: "" }} values={values} set={set} />
      {/* A set bit mutes the sound. */}
      <MaskCard title={t("beeper")} param="BF_BEEPER_DISABLED_MASK" bits={BF_BEEPS} inverted values={values} set={set} />
    </div>
  );
}

function MaskCard({ title, param, bits, inverted = false, values, set }: {
  title: string;
  param: string;
  bits: Readonly<Record<number, string>>;
  inverted?: boolean;
} & Pick<FcVisualProps, "values" | "set">) {
  const t = useTranslations("fcTables");
  const mask = values.get(param);
  const list = Object.entries(bits).filter(([, name]) => name).map(([bit, name]) => ({ bit: Number(bit), name }));
  const isOn = (bit: number) => mask !== undefined && ((mask >>> bit) & 1) === (inverted ? 0 : 1);
  return (
    <Card title={title} state={mask === undefined ? "empty" : "ready"} emptyText={t("notReported")} className="h-auto"
      trailing={mask !== undefined && <span className="text-xs text-text-tertiary">{t("switchedOn", { on: list.filter((b) => isOn(b.bit)).length, all: list.length })}</span>}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-x-8">
        {list.map(({ bit, name }) => (
          <Toggle key={bit} label={name} checked={isOn(bit)} className="min-h-8 justify-between" onChange={() => set(param, (mask! ^ (1 << bit)) >>> 0)} />
        ))}
      </div>
    </Card>
  );
}
