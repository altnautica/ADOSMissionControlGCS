"use client";

/**
 * @module hardware/radio/LinkHealthCard
 * @description Telemetry card surfacing the live WFB-ng link health
 * (RSSI, bitrate, channel, FEC counters) plus the topology + link
 * state badges and the brownout warning pill.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type {
  RadioLinkState,
  RadioLinkDiag,
  RadioTopology,
} from "@/lib/api/ground-station/types";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { reading } from "@/lib/reading";
import { rssiTone } from "./constants";
import {
  channelText,
  linkDiagLabel,
  linkDiagTone,
  linkStateLabel,
  linkStateTone,
  radioStackStateLabel,
  topologyLabel,
  type RadioStackState,
} from "./labels";
import { AdapterHealthPills } from "./AdapterHealthPills";
import { LinkChip } from "./LinkChip";

export interface LinkHealthCardProps {
  /** Null until the radio reports how it is powered. */
  topology: RadioTopology | null;
  linkState: RadioLinkState;
  showBrownoutWarning: boolean;
  pollError: string | null;
  rssiDbm: number | null;
  bitrateMbps: number | null;
  channel: number | null;
  freqMhz: number | null;
  bandwidthMhz: number | null;
  /**
   * Recovered / unrecoverable FEC block counts. Null when no live source
   * reported them: a stale snapshot rendering "0 lost" reads as a clean link.
   */
  fecRecovered: number | null;
  fecLost: number | null;
  driver: string | null;
  iface: string | null;
  /** `kernel` or `userspace`; the row renders only once the radio reports it. */
  radioBackend?: string | null;
  /** The userspace radio driver's version. */
  radiodVersion?: string | null;
  // Receive-side link quality. Optional — the local LAN poll omits them
  // and the radio reports them only once it has a reading, so each row
  // only renders when a value arrives.
  snrDb?: number | null;
  noiseDbm?: number | null;
  lossPercent?: number | null;
  mcsIndex?: number | null;
  rxSilentSeconds?: number | null;
  // Per-stream video-tx liveness. When true, the agent's watchdog has
  // detected a wedged video transmitter and is restarting it; the count
  // is how many times it has had to. Both null/absent until reported
  // and on the receive side.
  txVideoStalled?: boolean | null;
  txVideoStallKills?: number | null;
  // True when the control link is up (paired + peer heard) but no valid
  // WFB packets are decoding on the ground — the radio handshake worked
  // yet the video downlink isn't flowing.
  pairedNoVideo?: boolean;
  // Per-second valid WFB decode rate on the ground. Null on the transmit
  // side and until reported.
  validRxPacketsPerS?: number | null;
  // Count of destructive ground wfb_rx restarts the valid-packet
  // watchdog has fired. A climbing value means the receive link is
  // thrashing. Null on the transmit side and until reported.
  reacquireKills?: number | null;
  // Count of restarts the receive liveness watchdog fired because
  // wfb_rx was alive yet had stopped decoding (a process-silent stall,
  // distinct from a decode thrash). Null on the transmit side and until
  // reported.
  rxZombieKills?: number | null;
  // Selected WFB radio adapter chipset (e.g. "RTL8812EU"). Null/absent
  // until reported.
  adapterChipset?: string | null;
  // True when the selected adapter entered monitor mode and can inject.
  // An explicit false means no injection-capable adapter was found and
  // the agent refuses to transmit. Null/absent until reported — no
  // adapter warning renders in that case.
  adapterInjectionOk?: boolean | null;
  // True when the selected adapter enumerated on a slow (full-speed, 12 Mbps)
  // USB link instead of high-speed: the driver advances its tx_bytes counter
  // yet no usable RF leaves the antenna. `adapterUsbSpeedMbps` is the
  // enumerated speed. Null/absent until reported.
  adapterUsbDegraded?: boolean | null;
  adapterUsbSpeedMbps?: number | null;
  // Coarse radio-stack health rollup from the agent heartbeat: "ok" or
  // the reason the stack is not transmitting (no injection adapter,
  // unpaired, missing bind keys, or an incomplete radio stack). Null or
  // absent until reported — the row only renders when a value arrives.
  radioStackState?: RadioStackState | null;
  // WFB link-diagnosis verdict + received-frame counters. The verdict
  // chip and the two counter rows only render when the agent reports
  // them, so a missing value shows nothing (no
  // fabricated "healthy" verdict, no fabricated 0 counter).
  linkDiag?: RadioLinkDiag | null;
  packetsAll?: number | null;
  decryptErrors?: number | null;
  // Live transmit config (what wfb_tx is actually sending). `fecK`/`fecN`
  // are the running Reed-Solomon ratio; `adaptiveBitrateEnabled` flags the
  // closed-loop controller and `recommendedTierName` is its current rung.
  // Null/absent until reported — the FEC-ratio row and link-mode pill only
  // render when reported.
  fecK?: number | null;
  fecN?: number | null;
  adaptiveBitrateEnabled?: boolean | null;
  recommendedTierName?: string | null;
  /** Names which end of the link the readings come from, when that matters. */
  sideLabel?: string;
  /** Why no signal strength is shown, when the reason is not a fault. */
  rssiHint?: string;
}

/** Percent parity overhead of a Reed-Solomon (k, n) ratio, e.g. 8/12 → 50. */
function fecRedundancyPct(k: number, n: number): number {
  return k > 0 ? Math.round(((n - k) / k) * 100) : 0;
}

export function LinkHealthCard({
  topology,
  linkState,
  showBrownoutWarning,
  pollError,
  rssiDbm,
  bitrateMbps,
  channel,
  freqMhz,
  bandwidthMhz,
  fecRecovered,
  fecLost,
  driver,
  iface,
  radioBackend,
  radiodVersion,
  snrDb,
  noiseDbm,
  lossPercent,
  mcsIndex,
  rxSilentSeconds,
  txVideoStalled,
  txVideoStallKills,
  pairedNoVideo,
  validRxPacketsPerS,
  reacquireKills,
  rxZombieKills,
  adapterChipset,
  adapterInjectionOk,
  adapterUsbDegraded,
  adapterUsbSpeedMbps,
  radioStackState,
  linkDiag,
  packetsAll,
  decryptErrors,
  fecK,
  fecN,
  adaptiveBitrateEnabled,
  recommendedTierName,
  sideLabel,
  rssiHint,
}: LinkHealthCardProps) {
  const t = useTranslations("hardware.radio");
  // Link-mode pill: "Adaptive · <rung>" when the controller is armed, else
  // "Manual". Only shown when the agent reports the flag.
  const linkModeLabel =
    adaptiveBitrateEnabled == null
      ? null
      : adaptiveBitrateEnabled
        ? recommendedTierName
          ? t("linkModeAdaptive", { tier: recommendedTierName })
          : t("linkModeAdaptiveBare")
        : t("linkModeManual");
  return (
    <Card className="@container" title={t("title")} bodyClassName="gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <LinkChip tone={linkStateTone(linkState)}>{linkStateLabel(t, linkState)}</LinkChip>
        {linkDiag != null && (
          <LinkChip tone={linkDiagTone(linkDiag)} title={t("linkDiag.label")}>
            {linkDiagLabel(t, linkDiag)}
          </LinkChip>
        )}
        {sideLabel && <LinkChip>{sideLabel}</LinkChip>}
        {topology !== null && <LinkChip title={t("topology.label")}>{topologyLabel(t, topology)}</LinkChip>}
        {linkModeLabel && <LinkChip>{linkModeLabel}</LinkChip>}
        <AdapterHealthPills
          chipset={adapterChipset}
          injectionOk={adapterInjectionOk}
          usbDegraded={adapterUsbDegraded}
          usbSpeedMbps={adapterUsbSpeedMbps}
        />
        {showBrownoutWarning && <LinkChip tone="warning">{t("brownoutWarning")}</LinkChip>}
        {txVideoStalled && <LinkChip tone="error">{t("videoTxStalled")}</LinkChip>}
        {pairedNoVideo === true ? (
          <LinkChip tone="warning">{t("pairedNoVideo")}</LinkChip>
        ) : (
          validRxPacketsPerS != null &&
          validRxPacketsPerS > 0 && <LinkChip tone="success">{t("linkedBadge")}</LinkChip>
        )}
      </div>

      {pollError && (
        <p role="alert" className="rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
          {pollError}
        </p>
      )}

      <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
        <StatRow
          label={t("rssi")}
          value={reading(rssiDbm, "dBm")}
          tone={rssiTone(rssiDbm)}
          hint={rssiDbm == null ? rssiHint : undefined}
        />
        <StatRow label={t("bitrate")} value={reading(bitrateMbps, "Mbps", 1)} />
        <StatRow label={t("channel")} value={channelText(channel, freqMhz)} />
        <StatRow label={t("bandwidth")} value={reading(bandwidthMhz || null, "MHz")} />
        <StatRow label={t("fecRecovered")} value={fecRecovered} />
        <StatRow label={t("fecLost")} value={fecLost} />
        {packetsAll != null && (
          <StatRow label={t("packetsAll")} value={packetsAll} help={t("packetsAllHint")} />
        )}
        {decryptErrors != null && (
          <StatRow
            label={t("decryptErrors")}
            value={decryptErrors}
            tone={decryptErrors > 0 ? "warning" : "default"}
            help={t("decryptErrorsHint")}
          />
        )}
        {snrDb != null && <StatRow label={t("snr")} value={reading(snrDb, "dB")} />}
        {lossPercent != null && <StatRow label={t("loss")} value={reading(lossPercent, "%", 1)} />}
        {mcsIndex != null && <StatRow label={t("mcs")} value={mcsIndex} />}
        {fecK != null && fecN != null && (
          <StatRow label={t("fecRatio")} value={`${fecK} / ${fecN} (${fecRedundancyPct(fecK, fecN)}%)`} />
        )}
        {noiseDbm != null && <StatRow label={t("noise")} value={reading(noiseDbm, "dBm")} />}
        {rxSilentSeconds != null && (
          <StatRow label={t("rxIdle")} value={reading(rxSilentSeconds, "s", 1)} />
        )}
        {validRxPacketsPerS != null && (
          <StatRow
            label={t("validRxRate")}
            value={reading(validRxPacketsPerS, "/s")}
            tone={validRxPacketsPerS <= 0 ? "warning" : "default"}
          />
        )}
        {reacquireKills != null && reacquireKills > 0 && (
          <StatRow
            label={t("reacquireKills")}
            value={reacquireKills}
            tone="warning"
            help={t("reacquireKillsHint")}
          />
        )}
        {rxZombieKills != null && rxZombieKills > 0 && (
          <StatRow label={t("rxZombieKills")} value={rxZombieKills} tone="warning" help={t("rxZombieKillsHint")} />
        )}
        {txVideoStallKills != null && txVideoStallKills > 0 && (
          <StatRow label={t("videoTxRecoveries")} value={txVideoStallKills} />
        )}
        {radioStackState && (
          <StatRow
            text
            label={t("radioStack")}
            value={radioStackStateLabel(t, radioStackState)}
            tone={radioStackState === "ok" ? "default" : "warning"}
            help={t("radioStackHint")}
          />
        )}
        {driver && <StatRow label={t("driver")} value={driver} />}
        {iface && <StatRow label={t("iface")} value={iface} />}
        {radioBackend && (
          <StatRow
            text
            label={t("radioPath")}
            value={
              radioBackend === "userspace"
                ? t("radioPathUserspace", { version: radiodVersion ?? "" }).trim()
                : t("radioPathKernel")
            }
          />
        )}
      </div>
    </Card>
  );
}
