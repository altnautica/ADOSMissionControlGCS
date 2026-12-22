"use client";

/**
 * @module fc/security/EnrollmentProgress
 * @description How a key is getting on. The agent answers after sending
 * SETUP_SIGNING twice: under a second on a fast link, 5 to 10 s or never on a
 * slow radio. The text changes at 3, 10 and 30 s, so the operator knows
 * whether to wait or to give up.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export type EnrollmentProgressTier = "normal" | "slow" | "stuck" | "failed";

export const ENROLL_SLOW_MS = 3_000;
export const ENROLL_STUCK_MS = 10_000;
export const ENROLL_FAIL_MS = 30_000;
const TICK_MS = 500;

export function tierForElapsed(elapsedMs: number, failed = false): EnrollmentProgressTier {
  if (failed || elapsedMs >= ENROLL_FAIL_MS) return "failed";
  if (elapsedMs >= ENROLL_STUCK_MS) return "stuck";
  if (elapsedMs >= ENROLL_SLOW_MS) return "slow";
  return "normal";
}

export function EnrollmentProgress({ startedAt, failed, onRetry, onCancel }: {
  /** Wall-clock ms. */
  startedAt: number;
  failed: boolean;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("fcSigning.enrolling");
  const tk = useTranslations("fcPanels.enrollmentProgress");
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const elapsed = Math.max(0, now - startedAt);
  const tier = tierForElapsed(elapsed, failed);

  if (tier === "failed") {
    return (
      <div role="alert" className="mt-2 flex flex-col gap-2 rounded-md bg-status-error/10 p-3">
        <p className="flex items-center gap-2 text-ui font-medium text-status-error">
          <AlertTriangle size={14} className="shrink-0" aria-hidden />
          {t("failed")}
        </p>
        <p className="text-xs text-text-secondary">{t("failedBody")}</p>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={onRetry}>{tk("retry")}</Button>
          <Button variant="ghost" size="sm" onClick={onCancel}>{tk("cancel")}</Button>
        </div>
      </div>
    );
  }
  return (
    <p role="status" className="mt-2 flex items-center gap-2 text-ui text-text-secondary">
      <Loader2 size={14} className="shrink-0 animate-spin" aria-hidden />
      <span>{t(tier)}</span>
      {tier !== "normal" && <span className="font-mono text-xs tabular-nums text-text-tertiary">{Math.round(elapsed / 1000)} s</span>}
    </p>
  );
}
