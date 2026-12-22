/**
 * @module config/config-nav-items
 * @description The app settings pages, in nav order. The settings sidebar and
 * the command palette list the same set.
 * @license GPL-3.0-only
 */

import {
  Settings,
  Gamepad2,
  Video,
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

export interface ConfigNavItem {
  href: string;
  labelKey: string;
  icon: ReactNode;
}

export const CONFIG_NAV_ITEMS: ConfigNavItem[] = [
  { href: "/config", labelKey: "general", icon: <Settings size={14} /> },
  { href: "/config/operator", labelKey: "operator", icon: <User size={14} /> },
  { href: "/config/input", labelKey: "inputDevices", icon: <Gamepad2 size={14} /> },
  { href: "/config/aircraft-setup", labelKey: "aircraftSetup", icon: <Wrench size={14} /> },
  // `/config/can` shipped as a route with no entry here, so the only way in was
  // to type the URL — while `canConfig.slcanHint` tells the operator to
  // "Configure SLCAN via /config/can".
  { href: "/config/can", labelKey: "can", icon: <Network size={14} /> },
  { href: "/config/video", labelKey: "video", icon: <Video size={14} /> },
  { href: "/config/notifications", labelKey: "notifications", icon: <Bell size={14} /> },
  { href: "/config/theme", labelKey: "theme", icon: <Palette size={14} /> },
  { href: "/config/data", labelKey: "data", icon: <Database size={14} /> },
  { href: "/config/firmware", labelKey: "firmware", icon: <Zap size={14} /> },
  { href: "/config/plugins", labelKey: "plugins", icon: <Puzzle size={14} /> },
];
