"use client";

/**
 * @module plugins/PluginSettingsSections
 * @description The settings of an installed extension on its detail page:
 * every parameter its manifest declares, in the same panel the node's own tab
 * shows. The values are the plugin's per-drone config on that node, so an
 * install without a node has nothing to render.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";

import { parsePluginSettings } from "@/lib/plugins/parameters/plugin-settings";
import { PluginParametersPanel } from "./parameters/PluginParametersPanel";

export function PluginSettingsSections({
  deviceId,
  pluginId,
  contributes,
}: {
  /** Bare device id of the node the extension is installed on. */
  deviceId: string | null;
  pluginId: string;
  /** The `gcs.contributes` block of the node's own manifest detail. */
  contributes: unknown;
}) {
  const settings = useMemo(() => parsePluginSettings(contributes), [contributes]);
  if (!deviceId) return null;
  return (
    <PluginParametersPanel
      droneId={deviceId}
      pluginId={pluginId}
      parameters={settings.parameters}
      sections={settings.sections}
    />
  );
}
