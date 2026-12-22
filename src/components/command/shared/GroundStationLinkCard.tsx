"use client";

/**
 * @module GroundStationLinkCard
 * @description Receive-link health for the ground station's Overview: the
 * WFB-ng link readings, then what the receive adapter reports about its own USB
 * link and injection. A ground station's adapter fails in the same ways an
 * air-side one does while every quality figure keeps reading plausibly, so its
 * own report sits beside them.
 *
 * Both sources are this node's: the link snapshot its status poll writes and
 * its own capability slice. Each ages on its own stamp, and an old reading
 * blanks rather than keeping its colour.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useGroundStationStore } from "@/stores/ground-station-store";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import { useClockStore } from "@/stores/clock-store";
import { useClockTick } from "@/lib/agent/freshness";
import { LAN_SNAPSHOT_STALE_MS } from "@/stores/ground-station/link-store";
import { diagStatTone } from "@/components/hardware/radio/labels";
import {
  resolveAdapterInjection,
  resolveAdapterUsb,
  adapterInjectionLabel,
  adapterUsbLabel,
} from "@/components/hardware/radio/adapter-health";
import { Card } from "@/components/ui/card";
import { StatRow, type StatTone } from "@/components/ui/stat";
import { GsFreshnessBadge, useGsSliceFreshness } from "./gs-slice-freshness";

function rssiTone(dbm: number): StatTone {
  if (dbm > -65) return "default";
  return dbm > -78 ? "warning" : "error";
}

function snrTone(db: number): StatTone {
  if (db >= 20) return "default";
  return db >= 10 ? "warning" : "error";
}

// The receiver stamps this near 0 while frames flow. A growing value means the
// downlink has gone quiet.
function rxIdleTone(seconds: number): StatTone {
  if (seconds < 3) return "default";
  return seconds < 10 ? "warning" : "error";
}

export function GroundStationLinkCard({
  nodeDeviceId,
  lora,
}: {
  nodeDeviceId: string | null;
  /** The LoRa lane's state, on a node that has one. */
  lora?: ReactNode;
}) {
  const t = useTranslations("groundStationOverview.link");
  // Adapter phrases live in the shared radio catalogue so the ground station
  // and the air side name the same reading the same way.
  const tRadio = useTranslations("hardware.radio");
  const health = useGroundStationStore((s) => s.linkHealth);
  const linkHealthAt = useGroundStationStore((s) => s.linkHealthAt);
  const capabilities = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const radioFresh = useGsSliceFreshness(capabilities?.receivedAt ?? null) === "fresh";
  // Age the reading on the link-health stamp, not on the shared LAN fetch
  // stamp a WFB-config read also bumps.
  useClockTick();
  const now = useClockStore((s) => s.now);
  const live = linkHealthAt !== null && now - linkHealthAt <= LAN_SNAPSHOT_STALE_MS;
  const link = live ? health : null;
  const radio = radioFresh ? (capabilities?.radio ?? null) : null;

  const fecTotal = link ? link.fec_rec + link.fec_lost : 0;
  const fecRatio = link && fecTotal > 0 ? (link.fec_lost / fecTotal) * 100 : null;
  const rssi = link?.rssi_dbm ?? null;
  const snr = radio?.snrDb ?? null;
  const loss = radio?.lossPercent ?? null;
  const rxIdle = radio?.rxSilentSeconds ?? null;

  // The node's own reports; an absent one reads as unknown, never as healthy.
  const usb = resolveAdapterUsb({
    degraded: radio?.adapterUsbDegraded,
    speedMbps: radio?.adapterUsbSpeedMbps,
  });
  const injection = resolveAdapterInjection({
    injectionOk: radio?.adapterInjectionOk,
    chipset: radio?.adapterChipset,
  });

  return (
    <Card
      title={t("title")}
      trailing={
        <>
          {lora}
          {!live && <GsFreshnessBadge freshness={linkHealthAt === null ? "unread" : "stale"} />}
        </>
      }
    >
      <div className="@container">
        <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
          <StatRow label={t("rssi")} value={rssi} unit="dBm" tone={rssi === null ? "muted" : rssiTone(rssi)} />
          <StatRow label={t("snr")} value={snr?.toFixed(0)} unit="dB" tone={snr === null ? "muted" : snrTone(snr)} />
          <StatRow label={t("bitrate")} value={link?.bitrate_mbps?.toFixed(1)} unit="Mbps" />
          <StatRow
            label={t("fecLost")}
            value={fecRatio?.toFixed(1)}
            unit="%"
            tone={fecRatio !== null && fecRatio > 5 ? "warning" : "default"}
          />
          <StatRow
            label={t("loss")}
            value={loss?.toFixed(1)}
            unit="%"
            tone={loss !== null && loss > 5 ? "warning" : "default"}
          />
          <StatRow label={t("noise")} value={radio?.noiseDbm} unit="dBm" />
          <StatRow label={t("channel")} value={link?.channel} />
          <StatRow label={t("freq")} value={radio?.freqMhz} unit="MHz" />
          <StatRow label={t("mcs")} value={radio?.mcsIndex} />
          <StatRow
            label={t("rxIdle")}
            value={rxIdle?.toFixed(1)}
            unit="s"
            tone={rxIdle === null ? "muted" : rxIdleTone(rxIdle)}
          />
          {/* A receiver that keeps restarting, or that silently stopped decoding
              while still alive, is a degraded link. Listed only once a counter
              has fired. */}
          {radio?.reacquireKills != null && radio.reacquireKills > 0 && (
            <StatRow label={t("reacquires")} value={radio.reacquireKills} tone="warning" />
          )}
          {radio?.rxZombieKills != null && radio.rxZombieKills > 0 && (
            <StatRow label={t("rxRestarts")} value={radio.rxZombieKills} tone="warning" />
          )}
          <StatRow
            text
            label={t("usbLink")}
            help={usb.state === "degraded" ? tRadio("adapterUsbDegradedHint") : undefined}
            value={adapterUsbLabel(tRadio, usb)}
            tone={diagStatTone(usb.tone)}
          />
          <StatRow
            text
            label={t("adapter")}
            value={adapterInjectionLabel(tRadio, injection)}
            tone={diagStatTone(injection.tone)}
          />
        </div>
      </div>
    </Card>
  );
}
