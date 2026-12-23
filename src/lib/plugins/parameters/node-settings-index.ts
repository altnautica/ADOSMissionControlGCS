"use client";

/**
 * @module plugins/parameters/node-settings-index
 * @description Every setting the extensions on one node declare, in the words
 * their panels show, for a search that covers them. {@link focusPluginSetting}
 * asks the node's Extensions page to bring one into view; the page answers
 * when it is on screen, so it may be called before opening it.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { create } from "zustand";

import { useDronePluginParameters } from "@/hooks/use-drone-plugin-contributions";
import { useDemoModule } from "@/lib/demo/load";
import { isDemoMode } from "@/lib/utils";
import { resolveNodeAgentReach } from "../node-agent-reach";
import { loadPluginLocale, type PluginLocaleBundle } from "../plugin-locale";
import { layoutSettings } from "./plugin-settings";
import { manifestWords, parameterLabel } from "./words";

export interface PluginSettingEntry {
  pluginId: string;
  key: string;
  /** The extension's display name. */
  plugin: string;
  /** Title of the section the setting sits in; empty for one without. */
  section: string;
  label: string;
}

const NONE: Readonly<Record<string, PluginLocaleBundle>> = {};

export function useNodeSettingsIndex(deviceId: string | undefined): PluginSettingEntry[] {
  const plugins = useDronePluginParameters(deviceId);
  const lang = useLocale();
  const demo = isDemoMode();
  const demoLocales = useDemoModule("extensionLocales", demo);
  const [loaded, setLoaded] = useState(NONE);

  const ids = plugins.map((p) => p.pluginId).join("\n");
  useEffect(() => {
    const reach = demo || !deviceId || !ids ? null : resolveNodeAgentReach(deviceId);
    if (!reach) return;
    let alive = true;
    void Promise.all(ids.split("\n").map(async (id) => [id, await loadPluginLocale(reach, id, lang)] as const)).then((bundles) => {
      if (alive) setLoaded(Object.fromEntries(bundles));
    });
    return () => {
      alive = false;
    };
  }, [deviceId, ids, lang, demo]);

  return useMemo(
    () =>
      plugins.flatMap(({ pluginId, title, parameters, sections }) => {
        const strings = (demo ? demoLocales?.demoExtensionLocale(pluginId) : loaded[pluginId]) ?? {};
        return layoutSettings(parameters, sections).flatMap((section) =>
          section.parameters.map((param) => ({
            pluginId,
            key: param.key,
            plugin: title,
            section: section.title ? manifestWords(strings, section.title) : "",
            label: parameterLabel(param, strings),
          })),
        );
      }),
    [plugins, loaded, demo, demoLocales],
  );
}

interface SettingFocus {
  target: { pluginId: string; key: string } | null;
}

export const useSettingFocusStore = create<SettingFocus>(() => ({ target: null }));

/** Bring a setting into view on the node's Extensions page. */
export function focusPluginSetting(pluginId: string, key: string): void {
  useSettingFocusStore.setState({ target: { pluginId, key } });
}
