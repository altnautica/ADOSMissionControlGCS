"use client";

/**
 * @module fc/security/signing/UnsignedRiskBanner
 * @description The warning shown while the node reports that the flight
 * controller enforces signing on a serial link the agent cannot sign on. The
 * FC then drops the agent's own frames (stream rates, the parameter sweep,
 * swarm setpoints, the commands it sends itself). Renders nothing unless the
 * risk is reported `true`; an
 * unmeasured (null) risk is not a warning.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";

export function UnsignedRiskBanner({ risk }: { risk: boolean | null | undefined }) {
  const t = useTranslations("fcSigning");
  if (risk !== true) return null;
  return (
    <p role="alert" className="mb-3 flex items-start gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
      <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
      <span>{t("agentUnsigned")}</span>
    </p>
  );
}
