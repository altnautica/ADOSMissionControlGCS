"use client";

/**
 * @module ButtonMappingCard
 * @description The front-panel button mapping: one action picker per button
 * press (short and long for B1–B4), seeded from the profile's defaults under
 * the node's mapping. Save sends only the presses that differ from the
 * profile defaults, so a later change to a default still reaches the node.
 * An action the node reports but this app does not know stays selectable
 * under its raw name, so a save never rewrites it.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, type SelectOption } from "@/components/ui/select";
import {
  PANEL_BUTTONS,
  PANEL_BUTTON_ACTIONS,
  PANEL_BUTTON_DEFAULTS,
  buttonOverrides,
  type PanelProfile,
} from "@/lib/api/ground-station/types/ui";

const PRESSES = ["short", "long"] as const;

export interface ButtonMappingCardProps {
  /** The panel profile whose defaults the mapping is merged over. */
  profile: PanelProfile;
  /** The node's mapping, or null before it has been read. */
  mapping: Record<string, string> | null;
  /** Persist the presses that differ from the profile defaults (the node's
   * echo arrives as a new `mapping`). */
  onSave: (overrides: Record<string, string>) => Promise<void>;
}

export function ButtonMappingCard({ profile, mapping, onSave }: ButtonMappingCardProps) {
  const t = useTranslations("hardware.buttons");
  // Keyed by content: saving another panel setting hands back an equal mapping
  // in a new object, which must not drop the presses edited here.
  const mappingKey = JSON.stringify(mapping);
  const effective = useMemo<Record<string, string>>(
    () => ({ ...PANEL_BUTTON_DEFAULTS[profile], ...(JSON.parse(mappingKey) as Record<string, string> | null) }),
    [profile, mappingKey],
  );
  const [draft, setDraft] = useState<Record<string, string>>(effective);
  const [saving, setSaving] = useState(false);

  // A changed mapping (or the node's echo after a save) replaces the draft.
  useEffect(() => {
    setDraft(effective);
  }, [effective]);

  const known = useMemo<SelectOption[]>(
    () => PANEL_BUTTON_ACTIONS.map((a) => ({ value: a, label: t(`actions.${a}`) })),
    [t],
  );

  const dirty = Object.keys(draft).some((k) => draft[k] !== effective[k]);

  const optionsFor = (value: string): SelectOption[] =>
    known.some((o) => o.value === value) ? known : [...known, { value, label: value }];

  const setPress = (key: string, value: string) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      await onSave(buttonOverrides(draft, profile));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={t("title")} help={
        <>
          <p>{t("bindingHint")}</p>
          <p className="mt-1.5">{t("passthroughNote")}</p>
        </>
      }>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-2xs text-text-tertiary">
            <tr>
              <th className="py-1.5 pr-3 text-left font-medium">{t("button")}</th>
              <th className="py-1.5 pr-3 text-left font-medium">{t("shortPress")}</th>
              <th className="py-1.5 pr-3 text-left font-medium">{t("longPress")}</th>
            </tr>
          </thead>
          <tbody>
            {PANEL_BUTTONS.map((id) => (
              <tr key={id} className="border-t border-border-default">
                <td className="py-1 pr-3 font-mono text-text-primary">{id}</td>
                {PRESSES.map((press) => {
                  const key = `${id}_${press}`;
                  const value = draft[key];
                  return (
                    <td key={press} className="py-1 pr-3">
                      <Select
                        compact
                        ariaLabel={t("pickerLabel", {
                          button: id,
                          press: t(press === "short" ? "shortPress" : "longPress"),
                        })}
                        options={optionsFor(value)}
                        value={value}
                        onChange={(v) => setPress(key, v)}
                        disabled={mapping === null || saving}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        {mapping === null && <p className="mr-auto text-2xs text-text-tertiary">{t("notRead")}</p>}
        <div className="flex shrink-0 gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDraft(effective)}
            disabled={!dirty || saving}
          >
            {t("reset")}
          </Button>
          <Button variant="primary" size="sm" onClick={save} disabled={!dirty || saving}>
            {saving ? t("saving") : t("save")}
          </Button>
        </div>
      </div>
    </Card>
  );
}
