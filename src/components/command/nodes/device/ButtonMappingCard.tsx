"use client";

/**
 * @module ButtonMappingCard
 * @description The front-panel button mapping: one action picker per button
 * press (short and long for B1–B4), seeded from the profile's defaults under
 * the node's mapping. The picks wait in the page's change bar. A save sends
 * only the presses that differ from the profile defaults, so a later change to
 * a default still reaches the node. An action the node reports but this app
 * does not know stays selectable under its raw name, so a save never rewrites
 * it.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useDraftField, useDraftGroup } from "@/components/command/settings/SettingsForm";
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

const GROUP = "buttons";
const ID = "button.";

export interface ButtonMappingCardProps {
  /** The panel profile whose defaults the mapping is merged over. */
  profile: PanelProfile;
  /** The node's mapping, or null before it has been read. */
  mapping: Record<string, string> | null;
  /** Persist the presses that differ from the profile defaults (the node's
   * echo arrives as a new `mapping`); rejects when they did not land. */
  onSave: (overrides: Record<string, string>) => Promise<void>;
}

export function ButtonMappingCard({ profile, mapping, onSave }: ButtonMappingCardProps) {
  const t = useTranslations("hardware.buttons");
  const effective: Record<string, string> = { ...PANEL_BUTTON_DEFAULTS[profile], ...mapping };
  useDraftGroup(GROUP, (values) => {
    const edited = Object.fromEntries(Object.entries(values).map(([id, action]) => [id.slice(ID.length), action]));
    return onSave(buttonOverrides({ ...effective, ...edited }, profile));
  });
  const known = useMemo<SelectOption[]>(
    () => PANEL_BUTTON_ACTIONS.map((a) => ({ value: a, label: t(`actions.${a}`) })),
    [t],
  );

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
                {PRESSES.map((press) => (
                  <td key={press} className="py-1 pr-3">
                    <PressPicker
                      press={`${id}_${press}`}
                      label={t("pickerLabel", { button: id, press: t(press === "short" ? "shortPress" : "longPress") })}
                      current={effective[`${id}_${press}`]}
                      known={known}
                      disabled={mapping === null}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mapping === null && <p className="mt-3 text-2xs text-text-tertiary">{t("notRead")}</p>}
    </Card>
  );
}

function PressPicker({ press, label, current, known, disabled }: {
  press: string;
  label: string;
  current: string;
  known: SelectOption[];
  disabled: boolean;
}) {
  const field = useDraftField({
    id: `${ID}${press}`,
    group: GROUP,
    label,
    current,
    describe: (action) => known.find((o) => o.value === action)?.label ?? action,
  });
  // The node's own action stays in the list while another one is picked.
  const options = known.some((o) => o.value === current) ? known : [...known, { value: current, label: current }];
  return (
    <Select
      compact
      ariaLabel={label}
      options={options}
      value={field.value}
      onChange={field.onChange}
      disabled={disabled || field.saving}
    />
  );
}
