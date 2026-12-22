"use client";

/**
 * @module fc/security/KeyAgeNudge
 * @description Asks for a new signing key once this one is half a year old:
 * shared keys are usually replaced every 6 to 12 months. It can be put off
 * for a month, per drone.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";

export const KEY_AGE_NUDGE_DAYS = 180;
export const KEY_AGE_SNOOZE_DAYS = 30;
const DAY_MS = 24 * 3600 * 1000;
const STORAGE_KEY_PREFIX = "signing-age-nudge-snooze:";

export function KeyAgeNudge({ droneId, enrolledAt, onRotate, busy }: {
  droneId: string;
  enrolledAt: string | null;
  onRotate: () => void;
  busy?: boolean;
}) {
  const t = useTranslations("fcSigning");
  const tk = useTranslations("fcPanels.keyAgeNudge");
  // The drone it was put off for in this session; storage may refuse to keep it.
  const [snoozed, setSnoozed] = useState<string | null>(null);

  const days = enrolledAt === null ? null : daysSince(enrolledAt);
  if (days === null || days < KEY_AGE_NUDGE_DAYS || snoozed === droneId || readSnoozeUntil(droneId) > Date.now()) return null;
  return (
    <div role="note" className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
      <Clock size={14} className="shrink-0" aria-hidden />
      <span className="mr-auto">{t("keyAge", { days })}</span>
      <Button variant="secondary" size="sm" disabled={busy} onClick={onRotate}>{tk("rotateNow")}</Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          writeSnoozeUntil(droneId, Date.now() + KEY_AGE_SNOOZE_DAYS * DAY_MS);
          setSnoozed(droneId);
        }}
      >
        {tk("remindMeIn30Days")}
      </Button>
    </div>
  );
}

/** Whole days since an ISO time; null when it is not one. */
export function daysSince(iso: string): number | null {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : Math.floor((Date.now() - at) / DAY_MS);
}

function readSnoozeUntil(droneId: string): number {
  try {
    return Number(localStorage.getItem(STORAGE_KEY_PREFIX + droneId)) || 0;
  } catch {
    return 0;
  }
}

function writeSnoozeUntil(droneId: string, until: number): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + droneId, String(until));
  } catch {
    // Private mode or a full store: it stays put off until the page reloads.
  }
}
