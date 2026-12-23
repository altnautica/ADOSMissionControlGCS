/**
 * @module lib/settings/reset-page
 * @description Puts the settings of one settings page back to their defaults.
 * The language is left alone: a reset must not leave the operator in one they
 * cannot read.
 * @license GPL-3.0-only
 */

import { useCockpitPrefsStore } from "@/stores/cockpit-prefs-store";
import { useGcsLocationStore } from "@/stores/gcs-location-store";
import { useSettingsStore, type SettingsStoreState } from "@/stores/settings-store";
import { displayDefaults } from "@/stores/settings/display-slice";
import { networkDefaults } from "@/stores/settings/network-slice";

const PAGE_SETTINGS = {
  general: ["jurisdiction", "units", "autoConnectOnLoad", "autoReconnect", "demoMode", "locationEnabled"],
  notifications: [
    "audioEnabled",
    "audioVolume",
    "alertLowBattery",
    "alertGpsLost",
    "alertRcLost",
    "alertArmDisarm",
    "alertWaypoint",
    "alertFailsafe",
    "batteryWarningPct",
    "batteryCriticalPct",
    "alertPopupDuration",
  ],
  theme: ["themeMode", "accentColor", "pushThemeToAgents"],
} as const satisfies Record<string, readonly (keyof SettingsStoreState)[]>;

export type ResettablePage = keyof typeof PAGE_SETTINGS;

export function resetSettingsPage(page: ResettablePage): void {
  const defaults = { ...displayDefaults, ...networkDefaults };
  useSettingsStore.setState(Object.fromEntries(PAGE_SETTINGS[page].map((key) => [key, defaults[key]])));
  if (page === "general") useGcsLocationStore.getState().stopWatching();
  if (page === "notifications") useCockpitPrefsStore.getState().setVoicePrompts(true);
}
