"use client";

/**
 * @module fc/security/signing/SigningUnsupportedNotice
 * @description Why this vehicle cannot sign: its firmware, or no connection
 * to it. Until the node has answered, that is said instead.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ShieldOff } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";

/** `signing.capability.reason` values with a sentence of their own. */
const REASONS = ["fc_not_connected", "firmware_not_supported", "firmware_px4_no_persistent_store", "msp_protocol"] as const;

export function SigningUnsupportedNotice({ firmware, reason }: { firmware: string | null | undefined; reason: string | undefined }) {
  const t = useTranslations("fcSigning");
  const tr = useTranslations("fcPanels.signingUnsupportedNotice");
  const known = REASONS.find((r) => r === reason);
  return (
    <Card title={tr("signingNotAvailableOnThis")} icon={ShieldOff} help={tr("commandsSentToThisDrone")} className="h-auto">
      <p className="py-1 text-ui text-text-secondary">{t(`reason.${known ?? (reason === undefined ? "no_answer" : "other")}`)}</p>
      {firmware && <StatRow text label={t("firmware")} value={firmware} />}
    </Card>
  );
}
