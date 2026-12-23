"use client";

/**
 * @module hardware/radio/use-link-health-poll
 * @description Link health of a ground station once a second, and its radio
 * configuration (transmit power, backend) at a slower pace.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useGroundStationPoll } from "@/components/command/nodes/ground-station/use-gs-poll";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { LINK_POLL_MS, RADIO_CONFIG_POLL_MS } from "./constants";

/** The radio path the ground station reports: which backend drives the
 *  radio and, for the userspace driver, its version. */
export interface RadioPath {
  backend: string | null;
  radiodVersion: string | null;
}

const NO_RADIO_PATH: RadioPath = { backend: null, radiodVersion: null };

export function useLinkHealthPoll(agentUrl: string | null, apiKey: string | null) {
  const t = useTranslations("hardware.radio");
  const loadStatus = useGroundStationStore((s) => s.loadStatus);
  const invalidateLinkHealth = useGroundStationStore(
    (s) => s.invalidateLinkHealth,
  );
  const [wfbTxPowerDbm, setWfbTxPowerDbm] = useState<number | null>(null);
  const [radioPath, setRadioPath] = useState<RadioPath>(NO_RADIO_PATH);
  const [pollError, setPollError] = useState<string | null>(null);

  useGroundStationPoll(agentUrl, apiKey, LINK_POLL_MS, async (api, live) => {
    try {
      const status = await api.getStatus();
      if (!live()) return;
      loadStatus(
        {
          paired_drone: status.paired_drone ?? null,
          profile: status.profile ?? "unconfigured",
          uplink_active: status.uplink_active ?? null,
          pair_rearm: status.pair_rearm ?? null,
        },
        status.link_health,
      );
      setPollError(null);
    } catch (err) {
      if (!live()) return;
      const msg = err instanceof Error ? err.message : t("pollFailed");
      setPollError(msg);
      // The agent did not answer, so the last snapshot is no longer a
      // reading. Keeping it is what let the card report "connected, -58 dBm"
      // indefinitely after the ground station lost power.
      invalidateLinkHealth(msg);
    }
  });

  useGroundStationPoll(agentUrl, apiKey, RADIO_CONFIG_POLL_MS, async (api, live) => {
    // No answer means no reading, never the last value as if it were live.
    const wfb = await api.getWfb().catch(() => null);
    if (!live()) return;
    setWfbTxPowerDbm(typeof wfb?.tx_power_dbm === "number" ? wfb.tx_power_dbm : null);
    setRadioPath({
      backend: typeof wfb?.backend === "string" ? wfb.backend : null,
      radiodVersion: typeof wfb?.radiod_version === "string" ? wfb.radiod_version : null,
    });
  });

  return { wfbTxPowerDbm, radioPath, pollError };
}
