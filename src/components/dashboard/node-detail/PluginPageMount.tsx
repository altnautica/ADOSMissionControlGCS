"use client";

/**
 * @module node-detail/PluginPageMount
 * @description The body of a plugin Agent page, node surface or home page tab. Looks up the
 * loaded contribution for (install, panel) in the surrounding
 * `PluginHostProvider` and mounts it through `PluginContributionMount`, which
 * owns the capability gate and the iframe / inline branch. Until the bundle is
 * loaded (or when it cannot be) it says so rather than rendering nothing. An
 * Agent page ends with the settings the plugin declares for it.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { PluginParametersPanel } from "@/components/plugins/parameters/PluginParametersPanel";
import { usePluginHost, useSlotContributions } from "@/components/plugins/PluginHostProvider";
import { PluginContributionMount } from "@/components/plugins/PluginSlot";
import { useDronePluginParameters } from "@/hooks/use-drone-plugin-contributions";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { narrowSettings } from "@/lib/plugins/parameters/plugin-settings";
import type { PluginSlotName } from "@/lib/plugins/types";
import { cn } from "@/lib/utils";

export function PluginPageMount({
  slot,
  installId,
  panelId,
}: {
  slot: Extract<PluginSlotName, "node.agent.page" | "node.surface" | "node.home">;
  installId: string;
  panelId: string;
}) {
  const t = useTranslations("dronePanel.pluginSurface");
  const contribution = useSlotContributions(slot).find(
    (c) => (c.pluginInstallId ?? c.pluginId) === installId && c.panelId === panelId,
  );
  const deviceId = usePluginHost()?.deviceId ?? undefined;
  const bareId = deviceIdFromNodeId(deviceId) ?? deviceId;
  const plugin = useDronePluginParameters(slot === "node.agent.page" ? bareId : undefined).find(
    (p) => p.installId === installId || p.pluginId === contribution?.pluginId,
  );
  const settings = plugin && narrowSettings(plugin, { page: panelId });
  const withSettings = settings !== undefined && settings.parameters.length > 0;

  const page: ReactNode = contribution ? (
    <PluginContributionMount
      slot={slot}
      contribution={contribution}
      className={cn(
        "flex flex-col",
        !withSettings
          ? "min-h-0 flex-1"
          : // Above settings the pane scrolls. A framed page has no height of
            // its own, so it takes most of the pane.
            contribution.isolation === "inline"
            ? "shrink-0"
            : "h-[60vh] min-h-[480px] shrink-0",
      )}
    />
  ) : (
    <div className="m-3 rounded border border-border-default/60 bg-bg-tertiary/40 px-3 py-2 text-2xs text-text-tertiary" role="status">
      {t("unavailable")}
    </div>
  );
  if (!plugin || !withSettings || bareId === undefined) return page;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {page}
      <div className="flex flex-1 flex-col border-t border-border-default">
        <PluginParametersPanel
          droneId={bareId}
          pluginId={plugin.pluginId}
          parameters={settings.parameters}
          sections={settings.sections}
          className="p-4"
        />
      </div>
    </div>
  );
}
