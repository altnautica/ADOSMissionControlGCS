"use client";

/**
 * @module fc/betaflight/MaskCard
 * @description A switch per bit of one mask. Nothing can be switched until the
 * vehicle's mask is known, and bits without a name are kept as they are.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import type { FcToolsProps, FcVisualProps } from "@/components/fc/workbench/page-spec";

export function MaskCard({ title, param, bits, inverted = false, values, set, settledAt }: {
  title: string;
  param: string;
  bits: Readonly<Record<number, string>>;
  inverted?: boolean;
} & Pick<FcVisualProps, "values" | "set"> & Partial<Pick<FcToolsProps, "settledAt">>) {
  const t = useTranslations("fcTables");
  const mask = values.get(param);
  const list = Object.entries(bits).filter(([, name]) => name).map(([bit, name]) => ({ bit: Number(bit), name }));
  const isOn = (bit: number) => mask !== undefined && ((mask >>> bit) & 1) === (inverted ? 0 : 1);
  // The board switches a feature its build does not have back off when it stores the mask.
  const settled = settledAt?.(param);
  const refused = settled ? list.filter(({ bit }) => (((settled.asked ^ settled.held) >>> bit) & 1) === 1) : [];
  return (
    <Card title={title} state={mask === undefined ? "empty" : "ready"} emptyText={t("notReported")} className="h-auto"
      trailing={mask !== undefined && <span className="text-xs text-text-tertiary">{t("switchedOn", { on: list.filter((b) => isOn(b.bit)).length, all: list.length })}</span>}>
      {refused.length > 0 && (
        <p role="status" className="mb-1 text-2xs text-status-warning">{t("switchesTurnedBack", { names: refused.map(({ name }) => name).join(", ") })}</p>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-x-8">
        {list.map(({ bit, name }) => (
          <Toggle key={bit} label={name} checked={isOn(bit)} className="min-h-8 justify-between" onChange={() => set(param, (mask! ^ (1 << bit)) >>> 0)} />
        ))}
      </div>
    </Card>
  );
}
