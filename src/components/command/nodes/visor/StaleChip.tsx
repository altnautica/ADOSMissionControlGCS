"use client";

/**
 * @module visor/StaleChip
 * @description Marks a value kept from an earlier read because the latest read
 * of its route failed, with the value's real age, so it never reads as current.
 * Nothing while the latest read succeeded.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useClockTick } from "@/lib/agent/freshness";
import { formatDurationSeconds } from "@/lib/i18n/format";
import { useClockStore } from "@/stores/clock-store";

export function StaleChip({ readAt }: { readAt: number | undefined }) {
  const t = useTranslations("visor");
  useClockTick();
  const now = useClockStore((s) => s.now);
  if (readAt === undefined) return null;
  const age = formatDurationSeconds(Math.max(0, Math.round((now - readAt) / 1000)));
  return (
    <span role="status" className="rounded-sm bg-status-warning/10 px-1.5 py-0.5 text-2xs text-status-warning">
      {t("stale", { age })}
    </span>
  );
}
