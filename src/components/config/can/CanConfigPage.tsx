"use client";

/**
 * @module CanConfigPage
 * @description Top-level CAN configuration page composer.
 *
 * The bus status and the session on top, then one section at a time from a
 * tab strip, and a debug drawer opened from the title row.
 *
 * Bus setup, Node browser and Bus monitor work from parameters and the
 * frames the FC forwards. Per-node params, Diagnostics and Test utilities
 * talk to the nodes, so they run on the DroneCAN session the operator
 * opens from the session card; with none open they say so.
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Activity, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DroneChoice } from "@/components/config/DroneChoice";
import { Tabs, tabButtonId } from "@/components/ui/tabs";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { useDroneManager } from "@/stores/drone-manager";
import { CanStatusBanner } from "./CanStatusBanner";
import { BusSetupSection } from "./BusSetupSection";
import { NodeBrowserSection } from "./NodeBrowserSection";
import { BusMonitorSection } from "./BusMonitorSection";
import { DiagnosticsSection } from "./DiagnosticsSection";
import { NodeParamEditor } from "./NodeParamEditor";
import { TestUtilitiesSection } from "./TestUtilitiesSection";
import { DebugDrawer } from "./debug/DebugDrawer";
import { CanSessionCard } from "./CanSessionCard";
import { useBusSetup } from "./use-bus-setup";
import { useDroneCanSession } from "./use-dronecan-session";

type SectionId = "busSetup" | "nodeBrowser" | "perNodeParams" | "busMonitor" | "diagnostics" | "testUtilities";

export function CanConfigPage() {
  const t = useTranslations("canConfig");
  const tSection = useTranslations("canConfig.sections");
  const tSetup = useTranslations("aircraftSetup");

  const selectedDrone = useDroneManager((s) => s.getSelectedDrone());
  const connected = useDroneManager((s) => s.drones);
  const selectDrone = useDroneManager((s) => s.selectDrone);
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
  const [debugOpen, setDebugOpen] = useState(false);

  const setsUpBus = hasDrone && !isPx4;
  const setup = useBusSetup(setsUpBus);

  const sections: { id: SectionId; label: string }[] = [
    ...(isPx4 ? [] : [{ id: "busSetup" as const, label: tSection("busSetup") }]),
    { id: "nodeBrowser", label: tSection("nodeBrowser") },
    { id: "perNodeParams", label: tSection("perNodeParams") },
    { id: "busMonitor", label: tSection("busMonitor") },
    { id: "diagnostics", label: tSection("diagnostics") },
    { id: "testUtilities", label: tSection("testUtilities") },
  ];

  const { model } = setup;
  const items = Object.values(setup.fields).flat().filter((f) => model.dirty.has(f.param)).map((f) => {
    const before = model.previous(f.param);
    return { id: f.param, label: f.label, before: before === undefined ? "—" : f.format(before), after: f.format(model.values.get(f.param)!) };
  });
  if (!hasDrone) {
    const withCan = [...connected.values()].filter((d) => typeof d.protocol.enableCanForward === "function");
    return (
      <FcPage id="can" title={t("title")} help={t("subtitle")}>
        <DroneChoice title={tSetup("pickDronePlaceholder")} emptyText={t("noDrone")} drones={withCan} onPick={(id) => selectDrone(id)} />
      </FcPage>
    );
  }
  return (
    <FcPage
      id="can"
      title={t("title")}
      help={t("subtitle")}
      actions={
        <Button variant="secondary" icon={<Activity size={14} aria-hidden />} aria-expanded={debugOpen} onClick={() => setDebugOpen(!debugOpen)} data-testid="debug-drawer-toggle-open">
          {t("debug.title")}
        </Button>
      }
      loading={model.loading}
      error={model.error}
      onRefresh={setsUpBus ? model.refresh : undefined}
      changes={{ count: model.dirty.size, items, save: model.save, discard: model.discard, saving: model.saving }}
    >
      <div className="flex flex-col gap-3">
        <CanStatusBanner values={model.values} sessionOpen={sessionState.status === "open"} />
        {isPx4 && (
          <p className="flex items-center gap-2 rounded-md bg-bg-tertiary/50 px-3 py-2 text-xs text-text-secondary">
            <Info size={14} className="shrink-0 text-text-tertiary" aria-hidden />
            {t("px4BusSetup")}
          </p>
        )}
        <CanSessionCard
          state={sessionState}
          canForward={canForward}
          onOpen={(bus) => void openSession(bus)}
          onClose={() => void closeSession()}
        />

        <Tabs
          label={t("title")}
          tabs={sections}
          activeTab={activeSection}
          onChange={(id) => setActiveSection(id as SectionId)}
        />
        <div role="tabpanel" aria-labelledby={tabButtonId(activeSection)}>
          {activeSection === "busSetup" && <BusSetupSection setup={setup} />}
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
      {/* The state ribbon only shows while an update is mid-flight. */}
      <DebugDrawer mode="config" open={debugOpen} onOpenChange={setDebugOpen} />
    </FcPage>
  );
}
