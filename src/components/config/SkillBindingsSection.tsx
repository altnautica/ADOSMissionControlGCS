/**
 * Which key fires each skill, for the active preset: a preset selector and a
 * table of the bound skills with rebind and clear. Controller buttons are bound
 * in the Controls card above it, which also binds extension skills: every
 * button of a standard controller belongs to that table.
 *
 * @module config/SkillBindingsSection
 * @license GPL-3.0-only
 */

"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Keyboard, X, RotateCcw } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";
import { useSkillRegistry } from "@/lib/skills";
import { skillDisplayLabel } from "@/lib/skills/skill-label";
import { formatChord } from "@/lib/skills/chord";
import { DEFAULT_LOADOUT_ID } from "@/stores/settings/keybindings-slice";
import type { HotbarSlot } from "@/stores/settings/keybindings-slice";
import { useKeyCapture } from "@/hooks/use-binding-capture";
import { useKeyRebind } from "@/hooks/use-key-rebind";
import { LoadoutPresetBar } from "@/components/cockpit/LoadoutPresetBar";

export function SkillBindingsSection() {
  const t = useTranslations("skillBindings");
  const tRoot = useTranslations();
  const { toast } = useToast();

  const loadouts = useSettingsStore((s) => s.loadouts);
  const activeLoadoutId = useSettingsStore((s) => s.activeLoadoutId);
  const setSlotKey = useSettingsStore((s) => s.setSlotKey);
  const resetLoadoutToDefaults = useSettingsStore((s) => s.resetLoadoutToDefaults);

  const registrySkills = useSkillRegistry((s) => s.skills);

  const loadout = loadouts[activeLoadoutId] ?? loadouts[DEFAULT_LOADOUT_ID];
  const slots: HotbarSlot[] = loadout?.slots ?? [];

  const labelForSlot = useCallback(
    (index: number): string => {
      const skillId = loadout?.slots.find((s) => s.index === index)?.skillId;
      if (!skillId) return t("empty");
      const skill = registrySkills.get(skillId);
      return skill ? skillDisplayLabel(skill, tRoot) : skillId;
    },
    [loadout, registrySkills, t, tRoot],
  );

  /** The slot waiting for a key press. */
  const [capturing, setCapturing] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const rebind = useKeyRebind(labelForSlot);

  const keyCapture = useKeyCapture({
    onCapture: (chord) => {
      setCapturing(null);
      if (capturing !== null && loadout) setAnnouncement(rebind(loadout.id, capturing, chord));
    },
    onReserved: (chord) => {
      setCapturing(null);
      toast(t("reservedChord", { key: formatChord(chord) }), "warning");
    },
  });

  const startKey = (index: number) => {
    setCapturing(index);
    keyCapture.start();
  };

  const [confirmReset, setConfirmReset] = useState(false);
  const handleReset = () => {
    setConfirmReset(false);
    if (!loadout) return;
    resetLoadoutToDefaults(loadout.id);
    toast(t("resetDone"), "success");
    setAnnouncement(t("resetDone"));
  };

  // Only non-empty slots appear in the bindings table; the live bindings are
  // self-documenting, replacing the static cheatsheet.
  const boundSlots = slots.filter((s) => s.skillId !== null);

  const isDefault = activeLoadoutId === DEFAULT_LOADOUT_ID;

  return (
    <Card
      title={t("title")}
      help={t("configHint")}
      bodyClassName="gap-3"
      trailing={
        <Button variant="ghost" size="sm" className="pointer-coarse:min-h-12" icon={<RotateCcw size={12} />} onClick={() => setConfirmReset(true)}>
          {t("resetToDefaults")}
        </Button>
      }
    >
      <ConfirmDialog
        open={confirmReset}
        title={t("resetConfirmTitle")}
        message={t("resetConfirmMessage", { name: loadout?.name ?? "" })}
        confirmLabel={t("resetToDefaults")}
        variant="danger"
        onConfirm={handleReset}
        onCancel={() => setConfirmReset(false)}
      />

      <p className="text-2xs text-text-tertiary">{t("staysHere")}</p>
      <LoadoutPresetBar />

      {boundSlots.length === 0 ? (
        <p className="py-4 text-center text-xs text-text-tertiary">
          {isDefault ? t("noBindings") : t("noBindingsPreset")}
        </p>
      ) : (
        <div>
          <div className="overflow-x-auto">
            <table className="w-full text-ui">
              <thead className="text-2xs text-text-tertiary">
                <tr>
                  <th className="py-1.5 pr-3 text-left font-medium">{t("colSkill")}</th>
                  <th className="px-3 py-1.5 text-left font-medium">{t("colKey")}</th>
                </tr>
              </thead>
              <tbody>
                {boundSlots.map((slot) => {
                  const chordLabel = slot.key ? formatChord(slot.key) : null;
                  const capKey = capturing === slot.index;
                  return (
                    <tr
                      key={slot.index}
                      className="border-t border-border-default"
                    >
                      <td className="py-1.5 pr-3 text-text-primary">
                        {labelForSlot(slot.index)}
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startKey(slot.index)}
                            aria-label={
                              chordLabel
                                ? t("rebindKeyOf", { label: labelForSlot(slot.index), key: chordLabel })
                                : t("captureKeyOf", { label: labelForSlot(slot.index) })
                            }
                            className={cn(
                              "flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 font-mono text-xs pointer-coarse:min-h-12",
                              "focus-ring",
                              capKey
                                ? "border-accent-primary text-accent-primary motion-safe:animate-pulse"
                                : "border-border-default text-text-secondary hover:border-accent-primary",
                            )}
                          >
                            <Keyboard size={11} aria-hidden="true" />
                            <span>
                              {capKey
                                ? t("pressKey")
                                : (chordLabel ?? t("noKey"))}
                            </span>
                          </button>
                          {slot.key ? (
                            <button
                              type="button"
                              onClick={() =>
                                loadout &&
                                setSlotKey(loadout.id, slot.index, null)
                              }
                              aria-label={t("clearKeyOf", { label: labelForSlot(slot.index) })}
                              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary hover:text-status-error focus-ring pointer-coarse:size-12"
                            >
                              <X size={12} aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </Card>
  );
}
