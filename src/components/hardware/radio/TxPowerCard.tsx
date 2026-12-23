"use client";

/**
 * @module hardware/radio/TxPowerCard
 * @description TX power slider section. The slider itself lives in the
 * shared TxPowerSlider component; this card wraps it with the heading and
 * the per-driver hard-cap label.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { TxPowerSlider } from "@/components/hardware/TxPowerSlider";
import { Card } from "@/components/ui/card";
import type { SetTxPowerResult } from "@/lib/api/ground-station/types";

export interface TxPowerCardProps {
  txPowerDbm: number | null;
  txPowerMaxDbm: number;
  hostname: string | null;
  onApply: (dbm: number) => Promise<SetTxPowerResult>;
  /** Which end of the link this changes. */
  help?: string;
  /** Why the setting cannot be changed right now; disables the control. */
  blockedReason?: string;
}

export function TxPowerCard({
  txPowerDbm,
  txPowerMaxDbm,
  hostname,
  onApply,
  help,
  blockedReason,
}: TxPowerCardProps) {
  const t = useTranslations("hardware.radio");
  const initialSliderValue = txPowerDbm ?? 5;
  const safeMax = Math.max(1, txPowerMaxDbm);
  return (
    <Card
      title={t("txPower")}
      help={help}
      trailing={<span className="text-2xs text-text-tertiary">{t("txPowerHardCap", { max: safeMax })}</span>}
      bodyClassName="gap-3"
    >
      <TxPowerSlider
        currentDbm={txPowerDbm}
        maxDbm={safeMax}
        initialValue={initialSliderValue}
        confirmHostname={hostname}
        onApply={onApply}
        disabled={blockedReason !== undefined}
      />
      {blockedReason && <p className="text-xs text-status-warning">{blockedReason}</p>}
    </Card>
  );
}
