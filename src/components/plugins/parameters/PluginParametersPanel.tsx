"use client";

/**
 * @module plugins/parameters/PluginParametersPanel
 * @description An installed plugin's settings on one drone, drawn from its
 * manifest. The values are what the drone answered
 * (`GET /api/plugins/{id}/config`, the store the plugin itself reads); a
 * setting the drone does not hold says so, and a drone that could not be read
 * is named once at the top. Changes go to the plugin's per-drone config over
 * the node's own or its ground station's path; the shared vision detector is
 * written by its own picker, and an `agent.config` setting is shown only.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";

import type { SettingsSection } from "@/lib/plugins/parameters/plugin-settings";
import type { PluginParameter } from "@/lib/plugins/parameters/schema";
import { usePluginStrings } from "@/lib/plugins/use-plugin-strings";

import { SettingsPanelView, type SettingsPanelVariant } from "./SettingsPanelView";
import { useLiveReadings } from "./use-live-readings";
import { usePluginConfig } from "./use-plugin-config";

interface PluginParametersPanelProps {
  droneId: string;
  pluginId: string;
  parameters: PluginParameter[];
  sections?: SettingsSection[];
  variant?: SettingsPanelVariant;
  className?: string;
}

const NO_SECTIONS: SettingsSection[] = [];

/** Keyed by drone and plugin: one drone's values are never shown, or compared
 * against an edit, as another's. */
export function PluginParametersPanel(props: PluginParametersPanelProps) {
  return props.parameters.length === 0 ? null : <DronePluginSettings key={`${props.droneId}:${props.pluginId}`} {...props} />;
}

function DronePluginSettings({
  droneId,
  pluginId,
  parameters,
  sections = NO_SECTIONS,
  variant = "page",
  className,
}: PluginParametersPanelProps) {
  const settings = useMemo(() => ({ parameters, sections }), [parameters, sections]);
  const strings = usePluginStrings(droneId, pluginId);
  const config = usePluginConfig(droneId, pluginId);
  const live = useLiveReadings(droneId, pluginId, sections);
  return (
    <SettingsPanelView
      settings={settings}
      strings={strings}
      config={config}
      variant={variant}
      guardId={`plugin-settings:${droneId}:${pluginId}`}
      droneId={droneId}
      live={live}
      className={className}
    />
  );
}
