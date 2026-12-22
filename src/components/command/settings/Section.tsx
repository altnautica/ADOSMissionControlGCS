"use client";

/**
 * @module command/settings/Section
 * @description The notes the node settings pages share: why something is not
 * available, and that a polled reading is old.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";

/** A muted explanatory note (no path, unsupported profile, config-only). */
export function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md bg-bg-tertiary/50 px-3 py-2 text-xs text-text-secondary">
      {children}
    </div>
  );
}

/**
 * The outcome of a polled live read. Shown whenever the NEWEST poll failed,
 * not only before the first success: a page that keeps rendering its last
 * snapshot after the link drops must say the snapshot is old and how old.
 */
export function PollFailureNote({
  failed,
  fetchedAt,
  message,
}: {
  failed: boolean;
  /** Wall-clock ms of the last successful poll, or null when none landed. */
  fetchedAt: number | null;
  message: string;
}) {
  const t = useTranslations("nodeSettings");
  // Re-render on the shared clock so the age counts up.
  useClockTick();
  if (!failed) return null;
  return (
    <div role="status" className="rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
      {message}
      {fetchedAt !== null ? (
        <span className="block text-text-tertiary">
          {t("staleSnapshot", { age: getFreshness(fetchedAt).label })}
        </span>
      ) : null}
    </div>
  );
}
