"use client";

/**
 * @module CanConfigPage
 * @description Top-level CAN configuration page composer.
 *
 * The bus status and the session on top, then one section at a time from a
 * tab strip, and a collapsible debug drawer pinned to the right edge.
 *
 * Bus setup, Node browser and Bus monitor work from parameters and the
 * frames the FC forwards. Per-node params, Diagnostics and Test utilities
 * talk to the nodes, so they run on the DroneCAN session the operator
 * opens from the session card; with none open they say so.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, tabButtonId } from "@/components/ui/tabs";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { useDroneManager } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { CanStatusBanner } from "./CanStatusBanner";
import { BusSetupSection } from "./BusSetupSection";
import { NodeBrowserSection } from "./NodeBrowserSection";
import { BusMonitorSection } from "./BusMonitorSection";
import { DiagnosticsSection } from "./DiagnosticsSection";
import { NodeParamEditor } from "./NodeParamEditor";
import { TestUtilitiesSection } from "./TestUtilitiesSection";
import { DebugDrawer } from "./debug/DebugDrawer";
import { CanSessionCard } from "./CanSessionCard";
import { useDroneCanSession } from "./use-dronecan-session";

type SectionId = "busSetup" | "nodeBrowser" | "perNodeParams" | "busMonitor" | "diagnostics" | "testUtilities";

// Shadow read of the CAN parameters so the status banner can render
// bitrates without forcing every section to mount up-front. The
// component does not render values; it simply ensures the param map
// is warm.
const STATUS_BANNER_PARAMS = [
  "CAN_P1_BITRATE",
  "CAN_P2_BITRATE",
  "CAN_SLCAN_CPORT",
] as const;
const STATUS_BANNER_PARAMS_OPTIONAL = [...STATUS_BANNER_PARAMS] as string[];

export function CanConfigPage() {
  const t = useTranslations("canConfig");
  const tSection = useTranslations("canConfig.sections");

  const selectedDrone = useDroneManager((s) => s.getSelectedDrone());
  const hasDrone = !!selectedDrone;
  const canForward = typeof selectedDrone?.protocol?.enableCanForward === "function";
  // Bus setup edits ArduPilot's CAN_P*/CAN_D* family; PX4 configures its CAN
  // driver with UAVCAN_* under Parameters, so it gets the node tools only.
  const isPx4 = useFirmwareCapabilities().firmwareType === "px4";

  const { state: sessionState, open: openSession, close: closeSession } = useDroneCanSession();
  const client = sessionState.status === "open" ? sessionState.session.client : null;
  const transport = sessionState.status === "open" ? sessionState.session.transport : null;

  const [selectedSection, setActiveSection] = useState<SectionId>("busSetup");
  // The firmware can resolve after mount; never land PX4 on a hidden section.
  const activeSection: SectionId = isPx4 && selectedSection === "busSetup" ? "nodeBrowser" : selectedSection;
  const [selectedNodeIdForParams, setSelectedNodeIdForParams] = useState<number | null>(null);

  // Warm the param cache for the banner. This subscribes us to the
  // params map without rendering a panel UI, so banner readouts come
  // up immediately when the user lands on the page.
  const paramNames = useMemo(() => [...STATUS_BANNER_PARAMS], []);
  const optionalParams = useMemo(() => STATUS_BANNER_PARAMS_OPTIONAL, []);
  const { params } = usePanelParams({
    paramNames,
    optionalParams,
    panelId: "can-banner",
    autoLoad: hasDrone && !isPx4,
  });

  const sections: { id: SectionId; label: string }[] = [
    ...(isPx4 ? [] : [{ id: "busSetup" as const, label: tSection("busSetup") }]),
    { id: "nodeBrowser", label: tSection("nodeBrowser") },
    { id: "perNodeParams", label: tSection("perNodeParams") },
    { id: "busMonitor", label: tSection("busMonitor") },
    { id: "diagnostics", label: tSection("diagnostics") },
    { id: "testUtilities", label: tSection("testUtilities") },
  ];

  return (
    <FcPage id="can" title={t("title")} help={t("subtitle")}>
      <div className="flex flex-col gap-3">
        <CanStatusBanner params={params} />
        {isPx4 && (
          <p className="flex items-center gap-2 rounded-md bg-bg-tertiary/50 px-3 py-2 text-xs text-text-secondary">
            <Info size={14} className="shrink-0 text-text-tertiary" aria-hidden />
            {t("px4BusSetup")}
          </p>
        )}
        {hasDrone ? (
          <CanSessionCard
            state={sessionState}
            canForward={canForward}
            onOpen={(bus) => void openSession(bus)}
            onClose={() => void closeSession()}
          />
        ) : (
          <Card state="empty" emptyText={t("noDrone")} className="h-auto" />
        )}

        <Tabs
          className="overflow-x-auto"
          label={t("title")}
          tabs={sections}
          activeTab={activeSection}
          onChange={(id) => setActiveSection(id as SectionId)}
        />
        <div role="tabpanel" aria-labelledby={tabButtonId(activeSection)}>
          {activeSection === "busSetup" && <BusSetupSection />}
          {activeSection === "nodeBrowser" && (
            <NodeBrowserSection onSelectNode={(id) => {
              setSelectedNodeIdForParams(id);
              setActiveSection("perNodeParams");
            }} />
          )}
          {activeSection === "perNodeParams" && (
            selectedNodeIdForParams !== null ? (
              <NodeParamEditor
                nodeId={selectedNodeIdForParams}
                client={client}
                onClose={() => setSelectedNodeIdForParams(null)}
              />
            ) : (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <p className="text-ui text-text-secondary">{t("pickNode")}</p>
                <Button variant="secondary" onClick={() => setActiveSection("nodeBrowser")}>{t("openNodeBrowser")}</Button>
              </div>
            )
          )}
          {activeSection === "busMonitor" && <BusMonitorSection />}
          {activeSection === "diagnostics" && <DiagnosticsSection client={client} />}
          {activeSection === "testUtilities" && <TestUtilitiesSection client={client} transport={transport} />}
        </div>
      </div>
      {/* Closed by default; the state ribbon only shows while an update is mid-flight. */}
      <DebugDrawer mode="config" />
    </FcPage>
  );
}
