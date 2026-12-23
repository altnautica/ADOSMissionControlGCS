"use client";

/**
 * @module hardware/radio/RadioPanel
 * @description Hardware sub-view body for a ground station's WFB-ng radio
 * link. Composes link-health, channel and pairing cards while owning the
 * polling loops and the pair-flow callbacks. Transmit power, tuning and
 * calibration belong to the drone, so a card links there instead.
 * @license GPL-3.0-only
 */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { LinkHealthCard } from "./LinkHealthCard";
import { ChannelStateCard } from "./ChannelStateCard";
import { PairingCard } from "./PairingCard";
import { SetOnDroneCard } from "./SetOnDroneCard";
import { GsRepairingBanner } from "./GsRepairingBanner";
import { useLinkHealthPoll } from "./use-link-health-poll";
import { useRadioReadings } from "./use-radio-readings";
import { useRadioPairActions } from "./use-radio-pair-actions";

export interface RadioPanelProps {
  /** The ground station the panel is for, and its own agent connection. */
  nodeDeviceId: string | null;
  agentUrl: string;
  apiKey: string | null;
}

export function RadioPanel({ nodeDeviceId, agentUrl, apiKey }: RadioPanelProps) {
  const t = useTranslations("hardware.radio");

  const radioStackState = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.radioStackState,
  );

  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const [askUnpair, setAskUnpair] = useState(false);

  const { wfbTxPowerDbm, radioPath, pollError } = useLinkHealthPoll(agentUrl, apiKey);
  const {
    linkState,
    topology,
    rssiDbm,
    bitrateMbps,
    channel,
    freqMhz,
    bandwidthMhz,
    fecRecovered,
    fecLost,
    driver,
    iface,
    snrDb,
    noiseDbm,
    lossPercent,
    mcsIndex,
    rxSilentSeconds,
    txVideoStalled,
    txVideoStallKills,
    adapterChipset,
    adapterInjectionOk,
    adapterUsbDegraded,
    adapterUsbSpeedMbps,
    fecK,
    fecN,
    adaptiveBitrateEnabled,
    recommendedTierName,
    acquireState,
    channelLocked,
    reacquireKills,
    rxZombieKills,
    validRxPacketsPerS,
    linkDiag,
    packetsAll,
    decryptErrors,
    homeChannel,
    band,
    regDomain,
    monitorActive,
    txActive,
    peerLink,
    hopState,
    pairedNoVideo,
    showBrownoutWarning,
  } = useRadioReadings(nodeDeviceId, wfbTxPowerDbm);
  const {
    pairStatus,
    bindSession,
    bindBusy,
    unpairBusy,
    handleRetryPairStatus,
    handleOpenLocalBind,
    handleUnpair,
  } = useRadioPairActions(agentUrl, apiKey, withArmedOverride);

  return (
    <>
      <GsRepairingBanner />
      <CardPairs>
        <LinkHealthCard
          topology={topology}
          linkState={linkState}
          showBrownoutWarning={showBrownoutWarning}
          pollError={pollError}
          rssiDbm={rssiDbm}
          bitrateMbps={bitrateMbps}
          channel={channel}
          freqMhz={freqMhz}
          bandwidthMhz={bandwidthMhz}
          fecRecovered={fecRecovered}
          fecLost={fecLost}
          driver={driver}
          iface={iface}
          radioBackend={radioPath.backend}
          radiodVersion={radioPath.radiodVersion}
          snrDb={snrDb}
          noiseDbm={noiseDbm}
          lossPercent={lossPercent}
          mcsIndex={mcsIndex}
          rxSilentSeconds={rxSilentSeconds}
          txVideoStalled={txVideoStalled}
          txVideoStallKills={txVideoStallKills}
          pairedNoVideo={pairedNoVideo}
          validRxPacketsPerS={validRxPacketsPerS}
          reacquireKills={reacquireKills}
          rxZombieKills={rxZombieKills}
          adapterChipset={adapterChipset}
          adapterInjectionOk={adapterInjectionOk}
          adapterUsbDegraded={adapterUsbDegraded}
          adapterUsbSpeedMbps={adapterUsbSpeedMbps}
          radioStackState={radioStackState}
          linkDiag={linkDiag}
          packetsAll={packetsAll}
          decryptErrors={decryptErrors}
          fecK={fecK}
          fecN={fecN}
          adaptiveBitrateEnabled={adaptiveBitrateEnabled}
          recommendedTierName={recommendedTierName}
        />

        <ChannelStateCard
          homeChannel={homeChannel}
          channel={channel}
          freqMhz={freqMhz}
          band={band}
          regDomain={regDomain}
          monitorActive={monitorActive}
          txActive={txActive}
          peerLink={peerLink}
          hopState={hopState}
          acquireState={acquireState}
          channelLocked={channelLocked}
        />

        <PairingCard
          pairStatus={pairStatus}
          onRetryPairStatus={handleRetryPairStatus}
          bindSession={bindSession}
          bindBusy={bindBusy}
          unpairBusy={unpairBusy}
          onOpenLocalBind={handleOpenLocalBind}
          onUnpair={() => setAskUnpair(true)}
        />

        <SetOnDroneCard nodeDeviceId={nodeDeviceId} />
      </CardPairs>

      <ConfirmDialog
        open={askUnpair}
        variant="danger"
        title={t("pairing.confirmUnpairTitle")}
        message={t("pairing.confirmUnpairBody")}
        confirmLabel={t("pairing.actionUnpair")}
        typedPhrase="unpair"
        onCancel={() => setAskUnpair(false)}
        onConfirm={() => {
          setAskUnpair(false);
          void handleUnpair();
        }}
      />
      {armedOverrideDialog}
    </>
  );
}
