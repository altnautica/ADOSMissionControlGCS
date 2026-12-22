"use client";

/**
 * @module hardware/radio/ChannelStateCard
 * @description Surfaces the channel rendezvous and hop state of the WFB
 * link: the fixed home channel both sides boot on, the channel currently
 * in use, band, regulatory domain, whether the radio is in monitor mode
 * and actually transmitting, the peer-rendezvous state (linked vs
 * searching vs no peer) and the hop supervisor state. Read-only: the
 * agent owns channel/band/reg-domain config. Renders only when the agent
 * reports at least one of these fields, so a radio with no reading stays silent.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type {
  RadioPeerLink,
  RadioHopState,
  RadioAcquireState,
} from "@/lib/api/ground-station/types";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import {
  ACQUIRE_STATE_TONE,
  HOP_STATE_TONE,
  PEER_LINK_TONE,
  acquireStateLabel,
  bandLabel,
  channelText,
  hopStateLabel,
  peerLinkLabel,
} from "./labels";
import { LinkChip } from "./LinkChip";

export interface ChannelStateCardProps {
  homeChannel: number | null;
  channel: number | null;
  freqMhz: number | null;
  band: string | null;
  regDomain: string | null;
  monitorActive: boolean | null;
  txActive: boolean | null;
  peerLink: RadioPeerLink | null;
  hopState: RadioHopState | null;
  // Ground receive acquirer mode + its boolean lock flag. Null on the
  // transmit side and until reported.
  acquireState: RadioAcquireState | null;
  channelLocked: boolean | null;
}

export function ChannelStateCard({
  homeChannel,
  channel,
  freqMhz,
  band,
  regDomain,
  monitorActive,
  txActive,
  peerLink,
  hopState,
  acquireState,
  channelLocked,
}: ChannelStateCardProps) {
  const t = useTranslations("hardware.radio");

  // A radio that reports none of these hides the whole card, so the
  // panel doesn't show a row of dashes.
  const hasAnything =
    homeChannel != null ||
    band != null ||
    regDomain != null ||
    monitorActive != null ||
    txActive != null ||
    peerLink != null ||
    hopState != null ||
    acquireState != null ||
    channelLocked != null;
  if (!hasAnything) return null;

  return (
    <Card className="@container" title={t("channelState")} bodyClassName="gap-3">
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
        {peerLink != null && <LinkChip tone={PEER_LINK_TONE[peerLink]}>{peerLinkLabel(t, peerLink)}</LinkChip>}
        {hopState != null && (
          <LinkChip tone={HOP_STATE_TONE[hopState]}>
            {t("hop")}: {hopStateLabel(t, hopState)}
          </LinkChip>
        )}
        {acquireState != null && (
          <LinkChip tone={ACQUIRE_STATE_TONE[acquireState]}>
            {t("acquire")}: {acquireStateLabel(t, acquireState)}
          </LinkChip>
        )}
        {txActive != null && (
          <LinkChip tone={txActive ? "success" : "warning"}>
            {txActive ? t("txActiveBadge") : t("txIdleBadge")}
          </LinkChip>
        )}
      </div>

      <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
        {homeChannel != null && <StatRow label={t("homeChannel")} value={`CH ${homeChannel}`} />}
        <StatRow label={t("currentChannel")} value={channelText(channel, freqMhz)} />
        {band != null && <StatRow text label={t("band")} value={bandLabel(t, band)} />}
        <StatRow
          text
          label={t("operatingRegion")}
          value={regDomain ?? t("operatingRegionUnrestricted")}
          tone={regDomain == null ? "warning" : "default"}
        />
        {(monitorActive != null || txActive != null) && (
          <StatRow
            text
            label={t("monitorMode")}
            value={monitorActive == null ? null : monitorActive ? t("stateOn") : t("stateOff")}
            tone={monitorActive === false ? "warning" : "default"}
          />
        )}
        {channelLocked != null && (
          <StatRow
            text
            label={t("channelLocked")}
            value={channelLocked ? t("stateYes") : t("stateNo")}
            tone={channelLocked ? "default" : "warning"}
          />
        )}
      </div>
    </Card>
  );
}
