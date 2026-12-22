"use client";

/**
 * @module fc/workbench/use-draft-page
 * @description A page over a configuration table of its own rather than
 * parameters: reads it when the page opens, keeps the edited copy beside what
 * the vehicle holds, and hands `FcPage` its refresh, error and change bar.
 * @license GPL-3.0-only
 */

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { useSettingsParams } from "@/hooks/use-settings-params";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { PageChanges } from "./ChangeBar";

export interface DraftPageOptions<T> {
  /** Registry id of the page. */
  id: string;
  initial: T;
  /** Stable, like `write`: it runs on every open and drone switch. */
  read: (protocol: DroneProtocol) => Promise<T>;
  /** Writes what differs; throws with the reason when the vehicle refused. */
  write: (protocol: DroneProtocol, draft: T, saved: T) => Promise<void>;
  /** How many things the operator changed. */
  count: (draft: T, saved: T) => number;
  /** Why the draft cannot be saved as it is. */
  problem?: (draft: T) => string | null;
}

export interface DraftPage<T> {
  draft: T;
  saved: T;
  setDraft: (next: T | ((prev: T) => T)) => void;
  hasLoaded: boolean;
  /** Spread into `FcPage`. */
  page: { loading: boolean; error: string | null; onRefresh: () => void; changes: PageChanges };
}

const always = () => true;

/** Entries of a table that differ from the saved one, counting added and removed ones. */
export function countRows<T>(draft: readonly T[], saved: readonly T[]): number {
  let changed = Math.abs(draft.length - saved.length);
  for (let i = 0; i < Math.min(draft.length, saved.length); i++) {
    if (draft[i] !== saved[i] && JSON.stringify(draft[i]) !== JSON.stringify(saved[i])) changed += 1;
  }
  return changed;
}

export function useDraftPage<T>({ id, initial, read, write, count, problem }: DraftPageOptions<T>): DraftPage<T> {
  const t = useTranslations("panelCommit");
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  // The unsaved-changes dialog saves without the bar, so the check sits here too.
  const checked = useCallback(async (protocol: DroneProtocol, next: T, before: T) => {
    const reason = problem?.(next);
    if (reason) throw new Error(reason);
    await write(protocol, next, before);
  }, [problem, write]);
  const panel = useSettingsParams<T>({
    panelId: id, initial, read, write: checked, supported: always, unsupportedMessage: "", countChanges: count,
  });
  const { values, saved, dirty } = panel;
  const changed = useMemo(() => (dirty ? count(values, saved) : 0), [dirty, count, values, saved]);

  const save = async () => {
    setSaving(true);
    const { ok, message } = await panel.write();
    setSaving(false);
    if (ok) toast(t("flashWritten"), "success");
    else if (message) toast(message, "error");
  };

  return {
    draft: values,
    saved,
    setDraft: panel.setValues,
    hasLoaded: panel.hasLoaded,
    page: {
      loading: panel.loading && !saving,
      error: panel.error,
      onRefresh: () => void panel.read(),
      changes: {
        count: changed,
        save: () => void save(),
        discard: panel.discard,
        saving,
        // The flight controller stores these tables whole, which it does not do in flight.
        blocked: panel.isArmed ? panel.lockMessage : (changed > 0 && problem?.(values)) || undefined,
      },
    },
  };
}

/** Throws what an MSP write answered when it was refused. */
export function accepted(result: { success: boolean; message: string }): void {
  if (!result.success) throw new Error(result.message);
}

/** The link's iNav or MSP operations; a page that needs them fails its read without. */
export function inavOf(protocol: DroneProtocol): NonNullable<DroneProtocol["facets"]["inav"]> {
  if (!protocol.facets.inav) throw new Error("This connection does not carry iNav's configuration");
  return protocol.facets.inav;
}

export function mspOf(protocol: DroneProtocol): NonNullable<DroneProtocol["facets"]["msp"]> {
  if (!protocol.facets.msp) throw new Error("This connection does not carry MSP configuration");
  return protocol.facets.msp;
}
