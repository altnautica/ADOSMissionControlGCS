/**
 * @module hooks/use-key-rebind
 * @description Binds a key to a loadout slot. A key works for one skill, so
 * binding it takes it from the skill that had it: that is said in a toast,
 * with an Undo that gives both skills their keys back.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { formatChord } from "@/lib/skills/chord";
import { useSettingsStore } from "@/stores/settings-store";

/** Returns a function that binds `chord` to a slot and gives back the
 * sentence for a screen reader. `labelOf` names the skill in a slot. */
export function useKeyRebind(labelOf: (slotIndex: number) => string) {
  const t = useTranslations("skillBindings");
  const { toast } = useToast();
  return useCallback(
    (loadoutId: string, slotIndex: number, chord: string): string => {
      const { loadouts, setSlotKey } = useSettingsStore.getState();
      const slots = loadouts[loadoutId]?.slots ?? [];
      const previous = slots.find((s) => s.key === chord && s.index !== slotIndex);
      const replaced = slots.find((s) => s.index === slotIndex)?.key ?? null;
      setSlotKey(loadoutId, slotIndex, chord);
      const key = formatChord(chord);
      if (!previous) return t("announceKeyBound", { key, label: labelOf(slotIndex) });
      if (previous.skillId !== null) {
        toast(t("keyMoved", { key, label: labelOf(slotIndex), previous: labelOf(previous.index) }), "warning", {
          action: {
            label: t("undo"),
            onClick: () => {
              setSlotKey(loadoutId, slotIndex, replaced);
              setSlotKey(loadoutId, previous.index, chord);
            },
          },
        });
      }
      return t("announceKeyReassigned", { key, label: labelOf(slotIndex), previous: labelOf(previous.index) });
    },
    [labelOf, t, toast],
  );
}
