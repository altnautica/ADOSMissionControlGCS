"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import type { SelectOptionGroup } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useSettingsStore, type ThemeMode } from "@/stores/settings-store";
import { ACCENT_COLORS } from "@/components/onboarding/constants";

export function ThemeSection(): React.ReactNode {
  const t = useTranslations("settings.theme");
  const themeMode = useSettingsStore((s) => s.themeMode);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);
  const accentColor = useSettingsStore((s) => s.accentColor);
  const setAccentColor = useSettingsStore((s) => s.setAccentColor);
  const pushThemeToAgents = useSettingsStore((s) => s.pushThemeToAgents);
  const setPushThemeToAgents = useSettingsStore((s) => s.setPushThemeToAgents);

  const themeOptions: SelectOptionGroup[] = useMemo(() => [
    {
      label: t("groupCore"),
      options: [
        { value: "dark", label: t("dark") },
        { value: "light", label: t("light") },
        { value: "nvg", label: t("nvg") },
      ],
    },
    {
      label: t("groupSolarized"),
      options: [
        { value: "solarized-dark", label: t("solarizedDark") },
        { value: "solarized-light", label: t("solarizedLight") },
      ],
    },
    {
      label: t("groupDarkThemes"),
      options: [
        { value: "dracula", label: t("dracula") },
        { value: "catppuccin-mocha", label: t("catppuccinMocha") },
        { value: "catppuccin-frappe", label: t("catppuccinFrappe") },
        { value: "nord", label: t("nord") },
        { value: "gruvbox-dark", label: t("gruvboxDark") },
        { value: "one-dark", label: t("oneDark") },
        { value: "tokyo-night", label: t("tokyoNight") },
        { value: "rose-pine", label: t("rosePine") },
        { value: "monokai", label: t("monokai") },
        { value: "kanagawa", label: t("kanagawa") },
        { value: "synthwave", label: t("synthwave") },
        { value: "github-dark", label: t("githubDark") },
      ],
    },
    {
      label: t("groupLightThemes"),
      options: [
        { value: "catppuccin-latte", label: t("catppuccinLatte") },
        { value: "gruvbox-light", label: t("gruvboxLight") },
      ],
    },
    {
      label: t("groupMidTone"),
      options: [
        { value: "ayu-dark", label: t("ayuDark") },
        { value: "ayu-mirage", label: t("ayuMirage") },
        { value: "everforest-dark", label: t("everforestDark") },
      ],
    },
  ], [t]);

  return (
    <CardPairs>
      <Card title={t("theme")}>
        <SettingSelect
          label={t("colours")}
          value={themeMode}
          onChange={(value) => setThemeMode(value as ThemeMode)}
          options={themeOptions}
          placeholder={t("selectTheme")}
          searchable
          maxHeight={480}
        />
        <SettingSwitch
          label={t("pushToNodes")}
          help={t("pushToNodesHelp")}
          checked={pushThemeToAgents}
          onChange={setPushThemeToAgents}
        />
      </Card>
      <Card
        title={t("accentColor")}
        trailing={
          <span className="text-2xs text-text-tertiary">
            {t(ACCENT_COLORS.find((c) => c.value === accentColor)?.value ?? "blue")}
          </span>
        }
      >
        <div className="flex flex-wrap gap-2">
          {ACCENT_COLORS.map((color) => (
            <button
              key={color.value}
              type="button"
              onClick={() => setAccentColor(color.value)}
              aria-label={t(color.value)}
              aria-pressed={accentColor === color.value}
              className={cn(
                "h-12 w-12 cursor-pointer rounded-md border-2 transition-colors duration-press focus-ring",
                accentColor === color.value ? "border-text-primary" : "border-transparent hover:border-border-strong",
              )}
              // The swatch previews the accent itself, so it is the preset
              // hue, not the current theme's accent token.
              style={{ backgroundColor: color.hex }}
              title={t(color.value)}
            />
          ))}
        </div>
      </Card>
    </CardPairs>
  );
}
