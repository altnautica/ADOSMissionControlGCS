"use client";

/**
 * @module plugins/DronePluginParametersSection
 * @description The node Extensions page's settings: one block per installed
 * extension that declares parameters, rendering the native schema-driven
 * panel. Independent of tabs, so an extension that contributes parameters but
 * no tab (or only cockpit surfaces) is configurable here. Renders nothing when
 * no installed extension declares parameters. A setting picked in a search is
 * brought into view, its folded section opened first.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";

import { useDronePluginParameters, type DronePluginParameters } from "@/hooks/use-drone-plugin-contributions";
import { useSettingFocusStore } from "@/lib/plugins/parameters/node-settings-index";
import { revealInScroller } from "@/lib/reveal";
import { PluginParametersPanel } from "./parameters/PluginParametersPanel";

/** How long a picked setting waits for its control to become usable: about two
 * seconds, longer than a read takes. */
const FOCUS_FRAMES = 120;

export function DronePluginParametersSection({ agentId }: { agentId: string }) {
  const t = useTranslations("dronePlugins");
  const plugins = useDronePluginParameters(agentId);
  if (plugins.length === 0) return null;
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-text-secondary">
        {t("parametersSectionTitle")}
      </h3>
      {plugins.map((p) => (
        <PluginBlock key={p.pluginId} droneId={agentId} plugin={p} />
      ))}
    </section>
  );
}

function PluginBlock({ droneId, plugin }: { droneId: string; plugin: DronePluginParameters }) {
  const block = useRef<HTMLElement>(null);
  const wanted = useSettingFocusStore((s) => (s.target?.pluginId === plugin.pluginId ? s.target : null));

  useEffect(() => {
    if (!wanted || !block.current) return;
    const root = block.current;
    const param = plugin.parameters.find((p) => p.key === wanted.key);
    const section = root.querySelector<HTMLElement>(`[data-section="${CSS.escape(param?.ui?.group ?? "")}"]`);
    section?.querySelector<HTMLButtonElement>(':scope > button[aria-expanded="false"]')?.click();
    // The section's rows come with the next render, and their controls can be
    // used once the stored values are read.
    let frame = 0;
    const settle = (tries: number, revealed: boolean) => {
      const row = root.querySelector<HTMLElement>(`[data-param="${CSS.escape(wanted.key)}"]`);
      if (row && !revealed) revealInScroller(row);
      const controls = row?.querySelectorAll<HTMLElement>("input, select, textarea, button, [tabindex='0']") ?? [];
      const control = [...controls].find((el) => !el.matches(":disabled"));
      if (!control && tries > 0) {
        frame = requestAnimationFrame(() => settle(tries - 1, row !== null));
        return;
      }
      // A setting its condition hides has no row; its section says where it is.
      if (!row) revealInScroller(section ?? root);
      control?.focus({ preventScroll: true });
      useSettingFocusStore.setState({ target: null });
    };
    settle(FOCUS_FRAMES, false);
    return () => cancelAnimationFrame(frame);
  }, [wanted, plugin.parameters]);

  return (
    <section ref={block} aria-label={plugin.title} className="space-y-2">
      <h4 className="text-xs font-semibold text-text-primary">{plugin.title}</h4>
      <PluginParametersPanel
        droneId={droneId}
        pluginId={plugin.pluginId}
        parameters={plugin.parameters}
        sections={plugin.sections}
      />
    </section>
  );
}
