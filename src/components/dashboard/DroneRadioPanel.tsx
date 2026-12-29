"use client";

/**
 * @module DroneRadioPanel
 * @description Air-side radio view for a single drone. Reads the radio
 * snapshot from THIS node's slice of the capability store (never the
 * focused-agent slice, which can belong to another node) and renders link
 * state, topology, channel, FEC stats, the TX power slider and the link
 * tuning. Changes go to this node's own agent transport (direct or through its
 * ground station's relay), because the drone is the end that transmits video.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle, Radio as RadioIcon } from "lucide-react";
import {
  useAgentCapabilitiesStore,
  selectDeviceCapabilities,
} from "@/stores/agent-capabilities";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { WifiPowersaveCard } from "@/components/hardware/network/WifiPowersaveCard";
import { BROWNOUT_TX_FLOOR_DBM, DEFAULT_TX_MAX_DBM } from "@/components/hardware/radio/constants";
import { linkStateReach } from "@/lib/nodes/radio-reach";
import { useNodeDisplayName } from "@/lib/nodes/reach-provenance";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { LinkHealthCard } from "@/components/hardware/radio/LinkHealthCard";
import { LinkTuning } from "@/components/hardware/radio/LinkTuning";
import { TxPowerCard } from "@/components/hardware/radio/TxPowerCard";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { NodeEmptyState } from "@/components/command/nodes/NodeEmptyState";
import { Card } from "@/components/ui/card";
import { Page } from "@/components/ui/page";
import { StatRow } from "@/components/ui/stat";
import type { RadioState, SetTxPowerResult } from "@/lib/api/ground-station/types";
import { cn, formatDate, formatTime } from "@/lib/utils";

interface DroneRadioPanelProps {
  droneId: string;
  /** The node's agent device id (direct, or its relayed peer id). */
  nodeDeviceId: string | null;
}

export function DroneRadioPanel({ droneId, nodeDeviceId }: DroneRadioPanelProps) {
  const t = useTranslations("hardware.radio");
  const tDrone = useTranslations("droneRadio");

  const radio = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.radio ?? null,
  );
  const receivedAt = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.receivedAt ?? null,
  );
  // Re-render on the shared clock so the reading ages visibly.
  useClockTick();
  const freshness = getFreshness(receivedAt);
  // TX power is applied through this node's own transport; null when the GCS
  // holds no connection to it, never another node's.
  const agent = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = agent?.agentUrl ?? null;
  const apiKey = agent?.apiKey ?? null;
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();

  if (!radio) return <NodeEmptyState icon={RadioIcon} title={t("notSupported")} />;

  const linkState = radio.state;
  const topology = radio.topology;
  const rssiDbm = radio.rssiDbm;
  const txPowerDbm = radio.txPowerDbm;

  // The drone does not typically receive its own RF, so a null RSSI here is
  // expected — but WHICH explanation is truthful depends on the link (no fabricated reading).
  // On a link that is carrying frames (connected / degraded) the value lives on
  // the ground side, so the note points there. On an unverified link
  // (rf_unverified) nothing has confirmed reception, so pointing the operator at
  // the ground station would misdirect — the ground station has no RSSI to
  // report either. On a down link the dash is self-explanatory and
  // no note is shown.
  const rssiHint =
    rssiDbm != null
      ? undefined
      : linkStateReach(linkState) === "up"
        ? tDrone("rssiAirNote")
        : linkStateReach(linkState) === "unproven"
          ? tDrone("rssiUnverifiedNote")
          : undefined;

  const onApply = async (dbm: number): Promise<SetTxPowerResult> => {
    const api = groundStationApiFromAgent(agentUrl, apiKey);
    if (!api) {
      throw new Error(tDrone("noAgent"));
    }
    return withArmedOverride((force) => api.setTxPower(dbm, { force }));
  };

  return (
    <Page variant="wide">
      {(freshness.state === "stale" || freshness.state === "offline") && (
        <p
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-lg px-3 py-2 text-xs",
            freshness.state === "offline"
              ? "bg-status-error/10 text-status-error"
              : "bg-status-warning/10 text-status-warning",
          )}
        >
          <AlertTriangle size={12} aria-hidden="true" />
          {tDrone("staleReading", { age: freshness.label })}
        </p>
      )}
      {/* In a box of its own: a card fills its container, which here is the whole page. */}
      <div>
        <LinkHealthCard
          sideLabel={tDrone("airSideBadge")}
          rssiHint={rssiHint}
          topology={topology}
          linkState={linkState}
          showBrownoutWarning={
            topology === "host_vbus" && txPowerDbm != null && txPowerDbm > BROWNOUT_TX_FLOOR_DBM
          }
          pollError={null}
          rssiDbm={rssiDbm}
          bitrateMbps={radio.bitrateKbps != null ? radio.bitrateKbps / 1000 : null}
          channel={radio.channel}
          freqMhz={radio.freqMhz}
          bandwidthMhz={radio.bandwidthMhz}
          fecRecovered={radio.fecRecovered}
          fecLost={radio.fecLost}
          driver={radio.driver}
          iface={radio.iface}
          mcsIndex={radio.mcsIndex}
          adapterChipset={radio.adapterChipset}
          adapterInjectionOk={radio.adapterInjectionOk}
          adapterUsbDegraded={radio.adapterUsbDegraded}
          adapterUsbSpeedMbps={radio.adapterUsbSpeedMbps}
          linkDiag={radio.linkDiag}
          packetsAll={radio.packetsAll}
          decryptErrors={radio.decryptErrors}
          fecK={radio.fecK}
          fecN={radio.fecN}
          adaptiveBitrateEnabled={radio.adaptiveBitrateEnabled}
          recommendedTierName={radio.recommendedTierName}
        />
      </div>
      <CardPairs>
        <DronePairingTile radio={radio} />
        <TxPowerCard
          txPowerDbm={txPowerDbm}
          txPowerMaxDbm={radio.txPowerMaxDbm > 0 ? radio.txPowerMaxDbm : DEFAULT_TX_MAX_DBM}
          hostname={droneId}
          onApply={onApply}
          help={tDrone("txPowerScopeHint")}
          blockedReason={agentUrl ? undefined : tDrone("noAgent")}
        />
        {agentUrl && <LinkTuning nodeDeviceId={nodeDeviceId} agentUrl={agentUrl} apiKey={apiKey} radio={radio} />}
        <WifiPowersaveCard nodeDeviceId={nodeDeviceId} />
      </CardPairs>
      {armedOverrideDialog}
    </Page>
  );
}

/** Read-only mirror of the ground side's pairing card: the drone runs the bind
 * server and the ground station conducts the session, so nothing here starts one. */
function DronePairingTile({ radio }: { radio: RadioState }) {
  const t = useTranslations("hardware.radio");
  const paired = radio.paired === true;
  const peer = useNodeDisplayName(radio.pairedWithDeviceId) ?? radio.pairedWithDeviceId;
  const autoArmed = !paired && radio.autoPairEnabled === true;
  return (
    <Card title={t("pairing.title")}>
      <div className="mb-1">
        <LinkChip tone={paired ? "success" : autoArmed ? "muted" : "warning"}>
          {paired
            ? t("pairing.statusPaired", { peer: peer ?? t("pairing.selfDevice") })
            : autoArmed
              ? t("pairing.statusAutoArmed")
              : t("pairing.statusUnpaired")}
        </LinkChip>
      </div>
      {radio.publicKeyFingerprint && (
        <StatRow label={t("pairing.fingerprintLabel")} value={radio.publicKeyFingerprint} />
      )}
      {radio.pairedAt && (
        <StatRow
          label={t("pairing.pairedAtLabel")}
          value={`${formatDate(radio.pairedAt)} ${formatTime(radio.pairedAt)}`}
        />
      )}
      {autoArmed && <p className="text-xs text-text-secondary">{t("pairing.armedDescription")}</p>}
    </Card>
  );
}
