"use client";

/**
 * @module diagnostics/DiagnosticsPage
 * @description The link from this app's side: events, message rates, raw
 * frames, commands still waiting, buffers and the time it all takes.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { FillPage } from "@/components/fc/workbench/full-page";
import { downloadBlob } from "@/lib/download";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { CommandQueuePanel } from "./CommandQueuePanel";
import { EventTimeline } from "./EventTimeline";
import { FrameInspector } from "./FrameInspector";
import { MessageRatePanel } from "./MessageRatePanel";
import { PerformancePanel } from "./PerformancePanel";
import { RingBufferPanel } from "./RingBufferPanel";
import { diagnosticsReport } from "./report";

const TABS = { timeline: EventTimeline, rates: MessageRatePanel, frames: FrameInspector, queue: CommandQueuePanel, buffers: RingBufferPanel, perf: PerformancePanel };
type DiagTab = keyof typeof TABS;
const TAB_IDS = Object.keys(TABS) as DiagTab[];
/** Only MAVLink frames are logged, so an MSP link has nothing to show in these. */
const MSP_TAB_IDS = TAB_IDS.filter((id) => id !== "rates" && id !== "frames");

export function DiagnosticsPage() {
  const t = useTranslations("fcLive");
  const tNav = useTranslations("fcNav");
  const { toast } = useToast();
  const [picked, setTab] = useState<DiagTab>("timeline");
  const clear = useDiagnosticsStore((s) => s.clear);
  const protocol = useDroneManager(selectSelectedProtocol);
  const tabIds = protocol?.facets.msp ? MSP_TAB_IDS : TAB_IDS;
  const tab = tabIds.includes(picked) ? picked : "timeline";

  // While this page is mounted the adapter logs every frame into the store.
  useEffect(() => useDiagnosticsStore.getState().subscribeDiagnostics(), []);

  // The adapter formats raw bytes only while they are on screen. Keyed on the
  // selected link, so a drone switch moves the flag with it.
  useEffect(() => {
    const setEnabled = protocol?.setDiagnosticsEnabled?.bind(protocol);
    if (!setEnabled) return;
    setEnabled(tab === "frames");
    return () => setEnabled(false);
  }, [tab, protocol]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticsReport());
      toast(t("copied"), "success");
    } catch {
      toast(t("copyFailed"), "error");
    }
  };
  const save = () => downloadBlob(new Blob([diagnosticsReport()], { type: "application/json" }), `diagnostics-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`);
  const View = TABS[tab];

  return (
    <FcPage
      readsOnly
      id="diagnostics"
      title={tNav("diagnostics")}
      help={t("diagnosticsHelp")}
      actions={
        <>
          <Button variant="ghost" size="icon" aria-label={t("copyReport")} title={t("copyReport")} onClick={() => void copy()}><Copy size={14} aria-hidden /></Button>
          <Button variant="ghost" size="icon" aria-label={t("saveReport")} title={t("saveReport")} onClick={save}><Download size={14} aria-hidden /></Button>
          <Button variant="ghost" size="icon" aria-label={t("clear")} title={t("clear")} onClick={clear}><Trash2 size={14} aria-hidden /></Button>
        </>
      }
    >
      <FillPage>
        <Tabs label={tNav("diagnostics")} activeTab={tab} onChange={(id) => setTab(id as DiagTab)} tabs={tabIds.map((id) => ({ id, label: t(`tab.${id}`) }))} />
        <View />
      </FillPage>
    </FcPage>
  );
}
