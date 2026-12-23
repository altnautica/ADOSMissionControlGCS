/**
 * @module config/config-nav-items
 * @description The app settings pages, in nav order. The settings sidebar and
 * the command palette list the same set.
 * @license GPL-3.0-only
 */

import {
  Settings,
  Gamepad2,
  Bell,
  Palette,
  Database,
  Zap,
  User,
  Puzzle,
  Network,
  Wrench,
} from "lucide-react";
import type { ReactNode } from "react";
import { specString } from "@/lib/cockpit/spec-strings";

export interface ConfigNavItem {
  href: string;
  labelKey: string;
  icon: ReactNode;
  /** The settings on the page, for the settings search: full i18n paths, or
   * `spec:` and a string of the shared cockpit spec. */
  settings: string[];
  /** Settings only the desktop app shows. */
  desktopSettings?: string[];
}

/** A listed setting's name as its page shows it. `t` is the root translator. */
export function settingLabel(key: string, t: (path: string) => string): string {
  return key.startsWith("spec:") ? specString(key.slice("spec:".length)) : t(key);
}

export const CONFIG_NAV_ITEMS: ConfigNavItem[] = [
  { href: "/config", labelKey: "general", icon: <Settings size={14} />, settings: ["general.jurisdiction", "general.units", "settings.language", "general.autoConnect", "general.autoReconnect", "general.demoMode", "general.showPosition", "general.setupWizard", "general.tips", "desktopUpdate.versionLabel", "desktopUpdate.thirdPartyNotices"], desktopSettings: ["desktopUpdate.checkForUpdates"] },
  { href: "/config/operator", labelKey: "operator", icon: <User size={14} />, settings: ["operatorRegistry.profile.pilot", "operatorRegistry.profile.organisation", "operatorRegistry.profile.insurance", "operatorRegistry.aircraft.title", "operatorRegistry.battery.title", "operatorRegistry.equipment.title"] },
  { href: "/config/input", labelKey: "inputDevices", icon: <Gamepad2 size={14} />, settings: ["hardware.controllersSection.stickControl", "hardware.controllersSection.calibration", "inputDevices.stickMode", "inputDevices.deadzone", "spec:controls.expo_direct_only", "spec:controls.title", "spec:flow.on_screen_sticks", "spec:controls.tour.title", "spec:controls.rc.title", "skillBindings.title", "appPages.configInput.pairedBluetoothDevices"] },
  { href: "/config/aircraft-setup", labelKey: "aircraftSetup", icon: <Wrench size={14} />, settings: ["configNav.find.setupChecks", "configNav.find.calibration", "configNav.find.radio"] },
  // `/config/can` shipped as a route with no entry here, so the only way in was
  // to type the URL — while `canConfig.slcanHint` tells the operator to
  // "Configure SLCAN via /config/can".
  { href: "/config/can", labelKey: "can", icon: <Network size={14} />, settings: ["configNav.find.canBus", "configNav.find.canNodes", "configNav.find.canParams", "configNav.find.canMonitor", "configNav.find.canDiagnostics", "configNav.find.canTools"] },
  { href: "/config/notifications", labelKey: "notifications", icon: <Bell size={14} />, settings: ["notifications.enableAudio", "notifications.volumeLabel", "notifications.voicePrompts", "notifications.lowBattery", "notifications.gpsLost", "notifications.rcLost", "notifications.batteryWarning", "notifications.batteryCritical", "notifications.alertSoundsTitle", "notifications.alertDuration"] },
  { href: "/config/theme", labelKey: "theme", icon: <Palette size={14} />, settings: ["settings.theme.theme", "settings.theme.accentColor", "settings.theme.pushToNodes"] },
  { href: "/config/data", labelKey: "data", icon: <Database size={14} />, settings: ["data.backup.title", "data.backup.restore", "offlineMapManager.cacheTitle", "offlineMapManager.customSourceTitle", "video.title", "data.recording.onArm", "data.recording.onConnect"] },
  { href: "/config/firmware", labelKey: "firmware", icon: <Zap size={14} />, settings: ["configNav.find.flash", "configNav.find.canFirmware", "configNav.find.restoreParams"] },
  { href: "/config/plugins", labelKey: "plugins", icon: <Puzzle size={14} />, settings: ["plugins.developerModeLabel"] },
];
