"use client";

/**
 * @module drone-detail/DroneConfigureTab
 * @description The Setup tab: the configuration pages this vehicle has,
 * grouped and searchable, beside the open one.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useFcKeyboardShortcuts } from "@/hooks/use-fc-keyboard-shortcuts";
import { useFcPanelActionsStore } from "@/stores/fc-panel-actions-store";
import { useSettingsStore } from "@/stores/settings-store";
import { DEFAULT_FC_PAGE, FC_SECTIONS, visiblePages } from "@/components/fc/pages";
import { FcDisconnectedPlaceholder } from "@/components/fc/shared/FcDisconnectedPlaceholder";
import { FlashCommitBanner } from "@/components/fc/shared/FlashCommitBanner";
import { ConfigNav, type PluginPage } from "@/components/fc/workbench/ConfigNav";
import { ConfigSearch } from "@/components/fc/workbench/ConfigSearch";
import { useFcNavStore } from "@/components/fc/workbench/nav-store";
import { useGateVehicle } from "@/components/fc/workbench/use-vehicle-params";
import { firmwareFamily, type FirmwareFamily } from "@/components/fc/workbench/vehicle-gate";
import { RebootRequiredBanner } from "@/components/indicators/RebootRequiredBanner";
import { guardLeave } from "@/stores/dirty-panels-store";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { PluginSlot } from "@/components/plugins/PluginSlot";
import { PluginHostProvider } from "@/components/plugins/PluginHostProvider";
import { useFleetPluginContributions } from "@/hooks/use-fleet-plugin-contributions";
import { FcPanelRouter } from "./FcPanelRouter";
import { FcPanelErrorBoundary } from "./FcPanelErrorBoundary";
import { Select, type SelectOptionGroup } from "@/components/ui/select";

/** Prefix for a plugin-contributed FC tab's active-panel id, so the panel
 * switch can tell a plugin tab from a built-in FC panel. */
const FC_PLUGIN_PREFIX = "plugin:";

interface DroneConfigureTabProps {
  droneId: string;
  droneName: string;
  isConnected: boolean;
  /** The agent reports an FC on a serial port but the GCS has not finished
   * establishing the live MAVLink session yet. Shows a transient "linking"
   * state instead of the hard "connect a flight controller" placeholder. */
  fcLinking?: boolean;
  /** True when this node is backed by a companion agent (an SBC). Selects the
   * "companion online, no autopilot" empty state over the "connect an FC over
   * USB" one when no FC is present. */
  agentBacked?: boolean;
  /** This node's agent identity. The FC-source panel WRITES the agent's own
   * config, so it resolves its transport from this id rather than from the
   * focused-node connection store. */
  nodeDeviceId?: string | null;
}


const FIRMWARE_NAMES: Record<Exclude<FirmwareFamily, "other">, string> = {
  ardupilot: "ArduPilot",
  px4: "PX4",
  betaflight: "Betaflight",
  inav: "iNav",
};

export function DroneConfigureTab({
  droneId,
  droneName,
  isConnected,
  fcLinking = false,
  agentBacked = false,
  nodeDeviceId = null,
}: DroneConfigureTabProps) {
  const t = useTranslations("fcNav");
  const tPanel = useTranslations("dronePanel");
  const lastActivePanel = useSettingsStore((s) => s.lastActivePanel);
  const setLastActivePanelSetting = useSettingsStore((s) => s.setLastActivePanel);
  const [activePanel, setActivePanel] = useState(lastActivePanel || DEFAULT_FC_PAGE);
  // A panel that threw is not remembered, so a reload opens Setup on the
  // default page instead of the crash.
  const [crashedPanel, setCrashedPanel] = useState<string | null>(null);

  // Persist only while the FC link is up. Every capability reads as absent the
  // moment the link drops, so the reset effect below would jump the selection
  // and an unconditional persist would lose the operator's place on every blip.
  useEffect(() => {
    if (!isConnected) return;
    setLastActivePanelSetting(crashedPanel === activePanel ? "" : activePanel);
  }, [activePanel, crashedPanel, isConnected, setLastActivePanelSetting]);

  const saveToRam = useFcPanelActionsStore((s) => s.saveToRam);
  const refresh = useFcPanelActionsStore((s) => s.refresh);
  useFcKeyboardShortcuts(saveToRam ?? undefined, refresh ?? undefined);

  const rebootRequiredParams = useParamSafetyStore((s) => s.rebootRequiredParams);
  const rebootParamsList = useMemo(() => Array.from(rebootRequiredParams), [rebootRequiredParams]);

  const vehicle = useGateVehicle();
  const pages = useMemo(() => visiblePages(vehicle), [vehicle]);
  const entry = pages.find((p) => p.id === activePanel);

  // The operator's own page changes ask about unsaved edits first. The effect
  // that leaves a page the vehicle no longer has does not: it cannot wait.
  const openPage = useCallback((id: string, param?: string) => {
    const go = () => {
      useFcNavStore.getState().open(id, param);
    };
    if (id === activePanel) go();
    else guardLeave(go);
  }, [activePanel]);

  // A page asked for from the search, the overview or the command palette. It
  // waits here while the vehicle is still coming up.
  const pendingPage = useFcNavStore((s) => s.pendingPage);
  const takePending = useFcNavStore((s) => s.takePending);

  // Fleet `fc.tab` contributions: a GCS-level plugin can add a page for any
  // drone. Each renders its sandboxed iframe in the panel area.
  const fcPluginTabs = useFleetPluginContributions("fc.tab");
  const plugins = useMemo(
    (): PluginPage[] => fcPluginTabs.map((c) => ({ id: `${FC_PLUGIN_PREFIX}${c.panelId}`, title: c.title ?? c.panelId })),
    [fcPluginTabs],
  );
  const isPluginPanel = activePanel.startsWith(FC_PLUGIN_PREFIX);

  useEffect(() => {
    const exists = (id: string) => pages.some((p) => p.id === id) || plugins.some((p) => p.id === id);
    if (pendingPage !== null && exists(pendingPage)) {
      setActivePanel(pendingPage);
      takePending();
      return;
    }
    // A disconnect must never re-select: every gated page is gone while the
    // link is down, and the panel area shows the placeholder meanwhile. A page
    // this vehicle does not have, or a plugin's that was removed, falls back.
    if (isConnected && pages.length > 0 && !exists(activePanel)) setActivePanel(DEFAULT_FC_PAGE);
  }, [pages, plugins, activePanel, isConnected, pendingPage, takePending]);

  const family = vehicle.firmwareType && firmwareFamily(vehicle.firmwareType);
  const firmwareName = family && family !== "other" ? FIRMWARE_NAMES[family] : null;
  const title = (
    <div className="flex min-h-6 items-center gap-2">
      <h2 className="text-ui font-medium text-text-primary">{t("flightController")}</h2>
      {firmwareName && <span className="text-2xs text-text-tertiary">{firmwareName}</span>}
      {!isConnected && (
        // Without this the column is greyed-out rows that ignore clicks, with
        // the reason in a panel body the operator may have scrolled past.
        <span className="ml-auto text-2xs text-status-warning">
          {fcLinking ? t("linkingTitle") : t("fcDisconnectedShort")}
        </span>
      )}
    </div>
  );

  // The same choices as the side nav, for the picker that replaces it below md.
  const panelOptions: SelectOptionGroup[] = [
    ...FC_SECTIONS.map((section) => ({
      label: t(`sections.${section}`),
      options: pages.filter((p) => p.section === section).map((p) => ({
        value: p.id,
        label: t(p.labelKey),
        disabled: !(isConnected || p.agentSide === true),
      })),
    })),
    {
      label: t("sections.extensions"),
      options: plugins.map((p) => ({ value: p.id, label: p.title, disabled: !isConnected })),
    },
  ].filter((group) => group.options.length > 0);

  const fcSourceLink = (
    <button
      type="button"
      onClick={() => openPage("fc-source")}
      className="cursor-pointer text-xs font-medium text-accent-primary hover:underline focus-ring"
    >
      {t("fcSourceCta")}
    </button>
  );
  const panel = (
    <FcPanelErrorBoundary
      key={activePanel}
      message={tPanel("surfaceError")}
      retryLabel={tPanel("surfaceErrorRetry")}
      onError={() => {
        setCrashedPanel(activePanel);
        setLastActivePanelSetting("");
      }}
    >
      <FcPanelRouter entry={entry} droneId={droneId} droneName={droneName} nodeDeviceId={nodeDeviceId} />
    </FcPanelErrorBoundary>
  );

  return (
    // Below md the 200 px side nav would leave a phone almost no room for the
    // panel, so it gives way to a full-width picker above the panel.
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
      <div
        data-testid="fc-panel-picker"
        className="md:hidden flex-shrink-0 border-b border-border-default bg-bg-secondary px-3 py-2"
      >
        <div className="mb-1.5">{title}</div>
        <Select
          ariaLabel={t("flightController")}
          options={panelOptions}
          value={activePanel}
          onChange={openPage}
          searchable
          maxHeight={420}
          className="h-11"
        />
      </div>
      <nav
        aria-label={t("flightController")}
        className="hidden md:block md:w-[200px] border-r border-border-default bg-bg-secondary flex-shrink-0 overflow-y-auto"
      >
        <div className="px-3 pt-3">{title}</div>
        <ConfigSearch entries={pages} vehicle={vehicle} onOpen={openPage}>
          <ConfigNav entries={pages} plugins={plugins} activePage={activePanel} isConnected={isConnected} onOpen={openPage} />
        </ConfigSearch>
      </nav>

      <div className="flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col">
        {entry?.agentSide ? (
          // Agent-side, not FC-side: rendered before the connection gate
          // because this is the control that fixes a down FC link.
          panel
        ) : !isConnected ? (
          fcLinking ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
              <div className="h-6 w-6 rounded-full border-2 border-accent-primary/30 border-t-accent-primary animate-spin" />
              <p className="text-sm text-text-primary">{t("linkingTitle")}</p>
              <p className="text-xs text-text-tertiary max-w-sm">{t("linkingHint")}</p>
              {fcSourceLink}
            </div>
          ) : (
            <>
              <FcDisconnectedPlaceholder droneName={droneName} agentBacked={agentBacked} />
              {agentBacked && <div className="pb-6 text-center">{fcSourceLink}</div>}
            </>
          )
        ) : isPluginPanel ? (
          // Render the active plugin FC tab's sandboxed iframe. The slot host
          // mounts a fleet-scoped provider over the single active contribution.
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            <FcPluginPanel activePanelId={activePanel.slice(FC_PLUGIN_PREFIX.length)} />
          </div>
        ) : (
          <>
            {/* A page with the shared shell offers the flash write in its own bar. */}
            <div className="shrink-0 [&:has(~[data-fc-page])]:hidden"><FlashCommitBanner /></div>
            <RebootRequiredBanner rebootParams={rebootParamsList} />
            {panel}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Renders the active plugin-contributed FC tab's iframe. Filters the fleet
 * `fc.tab` contributions to the active panel and mounts a fleet-scoped
 * provider + slot over the single match.
 *
 * When the active id no longer resolves to a contribution (the plugin was
 * removed or disabled) this says so. It used to fall back to the built-in FC
 * router for whatever `activePanel` happened to name — which rendered an
 * unrelated FC panel under the plugin's own nav label.
 */
function FcPluginPanel({ activePanelId }: { activePanelId: string | null }) {
  const t = useTranslations("fcNav");
  const contributions = useFleetPluginContributions("fc.tab");
  const active = useMemo(
    () => contributions.filter((c) => c.panelId === activePanelId),
    [contributions, activePanelId],
  );
  if (active.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <p className="max-w-sm text-xs text-text-tertiary">
          {t("pluginPanelGone")}
        </p>
      </div>
    );
  }
  return (
    <PluginHostProvider deviceId={null} contributions={active}>
      <PluginSlot
        name="fc.tab"
        contributions={active}
        className="flex-1 min-h-0 flex flex-col"
        iframeClassName="flex-1 w-full border-0"
      />
    </PluginHostProvider>
  );
}
