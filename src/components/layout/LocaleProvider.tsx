/**
 * @module LocaleProvider
 * @description Client-side locale provider for next-intl. Reads locale from settings store
 * and provides the loaded message groups in that language (`lib/i18n/messages`). No
 * path-prefix routing — locale is stored in IndexedDB and applied client-side.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { IntlErrorCode, NextIntlClientProvider, type IntlError } from "next-intl";
import {
  getMessages,
  groupOf,
  hasLocaleGroups,
  loadLocaleGroups,
  setMessagesLocale,
  subscribeMessages,
} from "@/lib/i18n/messages";
import { useSettingsStore } from "@/stores/settings-store";

type AccentPair = { primary: string; hover: string };

/** The themes with a light background. */
const LIGHT_THEMES: ReadonlySet<string> = new Set(["light", "solarized-light", "catppuccin-latte", "gruvbox-light"]);

/** Dark-theme presets, plus a darker `light` pair per hue that keeps white
 *  text on an accent fill at 4.5:1 or better on the light themes. */
const ACCENT_PRESETS: Record<string, AccentPair & { light: AccentPair }> = {
  blue: { primary: "#3a82ff", hover: "#5b9aff", light: { primary: "#2563eb", hover: "#1d4ed8" } },
  green: { primary: "#22c55e", hover: "#34d06d", light: { primary: "#15803d", hover: "#166534" } },
  amber: { primary: "#f59e0b", hover: "#f7b13a", light: { primary: "#b45309", hover: "#92400e" } },
  red: { primary: "#ef4444", hover: "#f16363", light: { primary: "#dc2626", hover: "#b91c1c" } },
  lime: { primary: "#84cc16", hover: "#9bdf2a", light: { primary: "#4d7c0f", hover: "#3f6212" } },
  purple: { primary: "#a855f7", hover: "#b975f9", light: { primary: "#9333ea", hover: "#7e22ce" } },
  pink: { primary: "#ec4899", hover: "#f06dae", light: { primary: "#be185d", hover: "#9d174d" } },
  cyan: { primary: "#06b6d4", hover: "#22d3ee", light: { primary: "#0e7490", hover: "#155e75" } },
  orange: { primary: "#f97316", hover: "#fb923c", light: { primary: "#c2410c", hover: "#9a3412" } },
};

/** The theme actually applied to the document, which a kiosk or another
 *  surface may set directly on `<html data-theme>`. */
function useAppliedTheme(fallback: string): string {
  const [applied, setApplied] = useState(fallback);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const read = () => setApplied(root.getAttribute("data-theme") || fallback);
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, [fallback]);
  return applied;
}

interface LocaleProviderProps {
  children: React.ReactNode;
}

/** The accent variables the operator's accent choice writes inline on the root. */
const ACCENT_VARS = [
  "--alt-accent-primary",
  "--alt-accent-primary-hover",
  "--alt-accent-foreground",
] as const;

/** The group of a string that is missing only because it has not loaded yet. */
function pendingGroup(path: string) {
  const group = groupOf(path);
  return group && !hasLocaleGroups([group]) ? group : null;
}

/**
 * A screen normally loads its strings before it renders. One that did not
 * shows nothing for them, loads them, and renders again.
 */
function messageFallback({ namespace, key, error }: { namespace?: string; key: string; error: IntlError }): string {
  const path = namespace ? `${namespace}.${key}` : key;
  const group = error.code === IntlErrorCode.MISSING_MESSAGE ? pendingGroup(path) : null;
  if (!group) return path;
  queueMicrotask(() => {
    loadLocaleGroups([group]).catch((err: unknown) => console.warn("[locales] could not load", group, err));
  });
  return "";
}

export function LocaleProvider({ children }: LocaleProviderProps) {
  const locale = useSettingsStore((s) => s.locale);
  const themeMode = useSettingsStore((s) => s.themeMode);
  const accentColor = useSettingsStore((s) => s.accentColor);
  const loaded = useSyncExternalStore(subscribeMessages, getMessages, getMessages);

  useEffect(() => {
    void setMessagesLocale(locale);
  }, [locale]);

  useEffect(() => {
    // Update <html lang=""> attribute when locale changes
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = themeMode || "dark";
    }
  }, [themeMode]);

  const appliedTheme = useAppliedTheme(themeMode || "dark");

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement.style;
    // Night vision always wins: the operator's accent is a bright hue that
    // would override the nvg theme's own accent (badges, chips, buttons) and
    // break dark adaptation. Keyed on the theme applied to the document, so
    // nvg set directly on `<html>` drops the override too.
    if (appliedTheme === "nvg") {
      for (const name of ACCENT_VARS) root.removeProperty(name);
      return;
    }
    const preset = ACCENT_PRESETS[accentColor] || ACCENT_PRESETS.blue;
    const light = LIGHT_THEMES.has(appliedTheme);
    const pair = light ? preset.light : preset;
    root.setProperty("--alt-accent-primary", pair.primary);
    root.setProperty("--alt-accent-primary-hover", pair.hover);
    // The theme's own text colour was picked for its own accent. The darker
    // pairs carry white text, the bright presets black.
    root.setProperty("--alt-accent-foreground", light ? "#ffffff" : "#000000");
  }, [accentColor, appliedTheme]);

  /* UTC is deterministic across server + client render boundaries, which
   * avoids the next-intl ENVIRONMENT_FALLBACK hydration crash. Times
   * displayed through next-intl formatters are UTC-based; use the host
   * browser timezone explicitly with `new Date().toLocaleString(...)` when
   * wall-clock display is required. */
  return (
    <NextIntlClientProvider
      locale={loaded.locale}
      messages={loaded.messages}
      timeZone="UTC"
      getMessageFallback={messageFallback}
    >
      {children}
    </NextIntlClientProvider>
  );
}
