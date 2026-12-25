"use client";

/**
 * @module shared/use-recall-preview
 * @description The lines a fleet return shows before it is confirmed: how high
 * each aircraft comes back, then the pairs nothing keeps apart. Shared by every
 * dialog that sends more than one aircraft home.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { readRecallReturns, recallConflicts, type RecallReturn } from "@/lib/fleet-recall-conflicts";

/** Empty while `targets` is null (nothing is being asked) and until the
 * heights are read; a return can be confirmed before they are. */
export function useRecallPreview(targets: readonly { id: string; name: string }[] | null): string[] {
  const t = useTranslations("shared.rthallconfirmdialog");
  const [returns, setReturns] = useState<{ key: string; list: RecallReturn[] } | null>(null);
  // Callers rebuild the array on every render; who is in it is what counts.
  const key = targets === null ? null : JSON.stringify(targets.map(({ id, name }) => ({ id, name })));

  useEffect(() => {
    if (key === null) return;
    let live = true;
    void readRecallReturns(JSON.parse(key) as { id: string; name: string }[]).then((list) => {
      if (live) setReturns({ key, list });
    });
    return () => {
      live = false;
    };
  }, [key]);

  if (returns === null || returns.key !== key) return [];
  const bySlot = [...returns.list].sort((a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity));
  return [
    ...bySlot.map(({ name, slot, heightM }) => {
      const who = slot === null ? name : t("slotName", { slot, name });
      return heightM === null
        ? t("returnHeightUnknown", { name: who })
        : t("returnHeight", { name: who, height: Math.round(heightM) });
    }),
    ...recallConflicts(returns.list).map(({ a, b, heightM }) =>
      t("sharedReturn", { a, b, height: Math.round(heightM) }),
    ),
  ];
}
