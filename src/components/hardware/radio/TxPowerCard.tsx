"use client";

/**
 * @module hardware/radio/TxPowerCard
 * @description TX power slider section. The slider itself lives in the
 * shared TxPowerSlider component; this card wraps it with the heading,
 * the per-driver hard-cap label and the PHY-measured readback.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { TxPowerSlider } from "@/components/hardware/TxPowerSlider";
import { Card } from "@/components/ui/card";
import type { SetTxPowerResult } from "@/lib/api/ground-station/types";

export interface TxPowerCardProps {
  txPowerDbm: number | null;
  /** TX power measured back from the PHY; null when not measured, omitted
   * where no measurement is made. */
  txPowerReadbackDbm?: number | null;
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
  txPowerReadbackDbm,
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
      {txPowerReadbackDbm !== undefined && (
        <p className="text-2xs text-text-tertiary" data-testid="tx-power-readback">
          {t("txPowerMeasured", { value: txPowerReadbackDbm != null ? `${txPowerReadbackDbm} dBm` : "—" })}
        </p>
      )}
      {blockedReason && <p className="text-xs text-status-warning">{blockedReason}</p>}
    </Card>
  );
}
