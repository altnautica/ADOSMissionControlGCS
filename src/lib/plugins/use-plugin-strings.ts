"use client";

/**
 * @module plugins/use-plugin-strings
 * @description A plugin's own words in the app's language, for native surfaces
 * that show its manifest strings. Empty until the node has answered. Demo mode
 * has no node; it ships the published English strings of its extensions.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";

import { useDemoModule } from "@/lib/demo/load";
import { isDemoMode } from "@/lib/utils";
import { resolveNodeAgentReach } from "./node-agent-reach";
import { loadPluginLocale, type PluginLocaleBundle } from "./plugin-locale";

const NONE: PluginLocaleBundle = {};

export function usePluginStrings(droneId: string, pluginId: string): PluginLocaleBundle {
  const lang = useLocale();
  const demo = isDemoMode();
  const demoLocales = useDemoModule("extensionLocales", demo);
  const [strings, setStrings] = useState<PluginLocaleBundle>(NONE);
  useEffect(() => {
    if (demo || !pluginId) return;
    const reach = resolveNodeAgentReach(droneId);
    if (!reach) return;
    let alive = true;
    void loadPluginLocale(reach, pluginId, lang).then((bundle) => {
      if (alive) setStrings(bundle);
    });
    return () => {
      alive = false;
    };
  }, [droneId, pluginId, lang, demo]);
  return demo ? (demoLocales?.demoExtensionLocale(pluginId) ?? NONE) : strings;
}
