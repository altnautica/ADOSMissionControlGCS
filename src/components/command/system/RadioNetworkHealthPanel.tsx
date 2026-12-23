"use client";

/**
 * @module command/system/RadioNetworkHealthPanel
 * @description Curated radio + onboard-network health surface for field RCA,
 * shown for any node with a radio — a drone or a ground station alike, since
 * both run the same radio stack and both can hit the same faults. Live
 * indicators (regulatory domain + pin, channel + lock, onboard-WiFi health,
 * RF-unverified flag, adapter USB + injection health, radio-stack
 * state) come from the heartbeat-backed agent-capabilities store; a compact
 * recent-activity feed of the radio/network events (reg re-asserts, bind
 * failures, RF-unverified entry/clear, WiFi self-heals) comes from the
 * durable on-device store via `client.logging`. Degrades gracefully: a node
 * whose Black Box store is off, or cloud mode, shows the live indicators
 * with an empty, muted-note feed instead of crashing.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { Radio, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useRadioNetworkHealthStore } from "@/stores/radio-network-health-store";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NO_VALUE, Stat } from "@/components/ui/stat";
import type { RadioEventSeverity } from "@/lib/agent/radio-network-events";
import {
  diagStatTone,
  linkDiagTone,
  type RadioDiagTone,
} from "@/components/hardware/radio/labels";
import {
  resolveAdapterInjection,
  resolveAdapterUsb,
  adapterInjectionLabel,
  adapterUsbLabel,
} from "@/components/hardware/radio/adapter-health";
import {
  channelReading,
  linkDiagLabel,
  managementReading,
  reachbackReading,
  regionReading,
  rehomeReading,
  rfLinkReading,
  stackReading,
} from "./radio-health-reading";
import { useGsSliceFreshness } from "../shared/gs-slice-freshness";
import { formatLogTime } from "../shared/LogViewer";

const SEVERITY_DOT: Record<RadioEventSeverity, string> = {
  success: "bg-status-success",
  warning: "bg-status-warning",
  error: "bg-status-error",
};

const SEVERITY_TEXT: Record<RadioEventSeverity, string> = {
  success: "text-text-secondary",
  warning: "text-status-warning",
  error: "text-status-error",
};

/** Whether this node advertises any radio at all; a compute node or a drone
 * with no air-side adapter has nothing for this panel. */
export function useHasRadioSurface(nodeDeviceId: string | null): boolean {
  return useAgentCapabilitiesStore((s) => {
    const caps = selectDeviceCapabilities(s, nodeDeviceId);
    return (
      caps !== null &&
      (caps.radio !== null ||
        caps.radioStackState !== undefined ||
        caps.managementLink !== undefined ||
        caps.mgmtLinkMode !== undefined)
    );
  });
}

/** One live reading: words, coloured only when something is wrong. */
function Indicator({
  label,
  value,
  tone,
  help,
}: {
  label: string;
  value: string;
  tone: RadioDiagTone;
  /** What the reading is based on. */
  help?: string;
}) {
  return <Stat surface="inset" wrapValue label={label} value={value} tone={diagStatTone(tone)} help={help} />;
}

export function RadioNetworkHealthPanel({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const tq = useTranslations("command.radioNetworkHealthPanel");
  const t = useTranslations("hardware.radio");
  const tStore = useTranslations("blackbox");
  const tr = useTranslations("command.radioHealthReading");
  const hasRadioSurface = useHasRadioSurface(nodeDeviceId);
  // This node's own reading, never whichever node is attached. The radio
  // block is live state, so an old one is not shown as current.
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const radio = useGsSliceFreshness(caps?.receivedAt ?? null) === "fresh" ? (caps?.radio ?? null) : null;

  // The activity feed is read through this node's own connection, never the
  // focused one (which lags the render on a node switch), and shown only when
  // the store holds this node's feed.
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const mine = useRadioNetworkHealthStore((s) => s.deviceId === nodeDeviceId);
  const storeEvents = useRadioNetworkHealthStore((s) => s.recentEvents);
  const recentEvents = mine ? storeEvents : [];
  const wifiReassocRecent = useRadioNetworkHealthStore(
    (s) => s.wifiReassocRecent,
  );
  const available = useRadioNetworkHealthStore((s) => s.available) && mine;
  const loading = useRadioNetworkHealthStore((s) => s.loading);
  const loadEvents = useRadioNetworkHealthStore((s) => s.loadEvents);
  const clear = useRadioNetworkHealthStore((s) => s.clear);

  // Load when this node's connection attaches (and again if it changes);
  // clear on unmount so a freshly-focused node never shows another's feed.
  useEffect(() => {
    void loadEvents(nodeDeviceId, client);
    return () => clear();
  }, [nodeDeviceId, client, loadEvents, clear]);

  if (!hasRadioSurface) return null;

  const region = regionReading(radio, tr);
  const channel = channelReading(radio, tr);
  const rfLink = rfLinkReading(radio, recentEvents, tr);
  const txActive = radio?.txActive === true;
  const stack = stackReading(caps?.radioStackState, tr);
  const mgmt = managementReading(caps?.managementLink, tr);
  const reachback = reachbackReading(caps?.mgmtLinkMode, caps?.mgmtFailoverIface, tr);
  const rehome = rehomeReading(caps?.usbRehomeState, caps?.usbRehomeAttempts, tr);

  // PHY muted: the adapter is at the muted txpower floor, injecting frames
  // yet radiating nothing. The agent advances tx_bytes so the link reads
  // alive while no RF leaves the antenna. Surface it as its own loud pill.
  const phyMuted = radio?.phyMuted === true;

  // WFB link diagnosis plus the raw frames-seen / decrypt-error counters. All
  // null on agents that don't report them; each pill renders only when a real
  // value arrives (no fabricated verdict or zero counter).
  const linkDiag = radio?.linkDiag ?? null;
  const packetsAll = radio?.packetsAll ?? null;
  const decryptErrors = radio?.decryptErrors ?? null;

  // Adapter health. Both readings come from the node's own report, so an
  // absent one reads as unknown rather than green: a chipset name says a
  // device was identified, never that it can inject.
  const injection = resolveAdapterInjection({
    injectionOk: radio?.adapterInjectionOk,
    chipset: radio?.adapterChipset,
  });
  const pinnedAdapter = caps?.macStability?.adapters?.find(
    (a) => a.state === "pinned",
  );
  const adapterValue = pinnedAdapter
    ? `${adapterInjectionLabel(t, injection)} · ${t("adapterMacPinned")}`
    : adapterInjectionLabel(t, injection);

  // USB link of the selected adapter. An adapter that enumerated below high
  // speed advances its transmit counter while emitting almost no RF, so this
  // is the reading that explains an otherwise healthy-looking dead link.
  const usb = resolveAdapterUsb({
    degraded: radio?.adapterUsbDegraded,
    speedMbps: radio?.adapterUsbSpeedMbps,
  });

  return (
    <Card
      className="@container"
      title={tq("radioNetworkHealth")}
      icon={Radio}
      trailing={
        <Button
          size="sm"
          variant="ghost"
          icon={<RefreshCw size={12} />}
          loading={loading}
          onClick={() => void loadEvents(nodeDeviceId, client)}
        >
          {tq("refresh")}
        </Button>
      }
      bodyClassName="gap-3"
    >
      <div className="grid grid-cols-2 gap-2 @min-[520px]:grid-cols-3">
        <Indicator
          label={tq("operatingRegion")}
          value={region.value}
          tone={region.unrestricted ? "warning" : "success"}
        />
        <Indicator label={tq("channelLock")} value={channel.value} tone={channel.tone} />
        <Indicator
          label={tq("onboardWiFi")}
          value={!available ? NO_VALUE : wifiReassocRecent ? tq("wifiReassociating") : tq("wifiStable")}
          tone={!available ? "muted" : wifiReassocRecent ? "warning" : "success"}
        />
        <Indicator
          label={tq("rfLink")}
          value={rfLink.value}
          tone={rfLink.tone}
          help={rfLink.title}
        />
        {linkDiag != null ? (
          <Indicator
            label={tq("linkDiagnosis")}
            value={linkDiagLabel(linkDiag, tr)}
            tone={linkDiagTone(linkDiag)}
          />
        ) : null}
        {packetsAll != null ? (
          <Indicator
            label={tq("packetsSeen")}
            value={String(packetsAll)}
            tone="muted"
          />
        ) : null}
        {decryptErrors != null ? (
          <Indicator
            label={tq("decryptErrors")}
            value={String(decryptErrors)}
            tone={decryptErrors > 0 ? "warning" : "muted"}
          />
        ) : null}
        <Indicator
          label={tq("phyStatus")}
          value={
            phyMuted ? tq("phyMuted") : txActive ? tq("phyTransmitting") : tq("phyIdle")
          }
          tone={phyMuted ? "error" : txActive ? "success" : "muted"}
        />
        <Indicator
          label={t("adapterInjection.label")}
          value={adapterValue}
          tone={injection.tone}
        />
        <Indicator
          label={t("adapterUsb.label")}
          value={adapterUsbLabel(t, usb)}
          tone={usb.tone}
          help={
            usb.state === "degraded" ? t("adapterUsbDegradedHint") : undefined
          }
        />
        <Indicator label={tq("radioStack")} value={stack.value} tone={stack.tone} />
        {mgmt.value ? (
          <Indicator
            label={tq("managementLink")}
            value={mgmt.value}
            tone={mgmt.tone}
          />
        ) : null}
        {reachback.value ? (
          <Indicator
            label={tq("reachBack")}
            value={reachback.value}
            tone={reachback.tone}
          />
        ) : null}
        {rehome.value ? (
          <Indicator label={tq("usbRehome")} value={rehome.value} tone={rehome.tone} />
        ) : null}
      </div>

      {mgmt.note ? (
        <p className="text-xs text-status-warning">{mgmt.note}</p>
      ) : null}
      {reachback.note ? (
        <p
          className={cn(
            "text-xs",
            reachback.tone === "error" ? "text-status-error" : "text-status-warning",
          )}
        >
          {reachback.note}
        </p>
      ) : null}
      {rehome.note ? (
        <p
          className={cn(
            "text-xs",
            rehome.tone === "error" ? "text-status-error" : "text-status-warning",
          )}
        >
          {rehome.note}
        </p>
      ) : null}

      <div>
        <div className="mb-1 flex items-baseline gap-2 text-2xs text-text-tertiary">
          <span>{tq("recentActivity")}</span>
          <span className="tabular-nums">{tq("eventCount", { count: recentEvents.length })}</span>
        </div>
        <div className="max-h-[200px] overflow-y-auto rounded-md bg-bg-tertiary/50 py-1">
          {recentEvents.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-text-tertiary">
              {available ? tq("noEvents") : tStore("historyNeedsStore")}
            </p>
          ) : (
            recentEvents.map((e) => (
              <div key={e.id} className="flex items-center gap-2 px-2.5 py-1">
                <span className="shrink-0 font-mono text-2xs text-text-tertiary">{formatLogTime(e.ts)}</span>
                <span className={cn("size-1.5 shrink-0 rounded-full", SEVERITY_DOT[e.severity])} />
                <span className={cn("flex-1 text-xs", SEVERITY_TEXT[e.severity])}>{tq(`event.${e.text.key}`, e.text.values)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </Card>
  );
}
