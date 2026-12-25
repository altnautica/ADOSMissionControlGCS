"use client";

/**
 * @module hardware/radio/use-radio-calibration
 * @description Saved-setting, sweep, restore and measure callbacks the link calibration wizard runs against.
 * @license GPL-3.0-only
 */

import { useCallback, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import type { VideoConfigView } from "@/lib/agent/agent-api.generated";
import type { CalMeasurement, CalSavedSetting, CalTrio } from "@/lib/api/ground-station/calibration";
import type { VideoConfigResponse } from "@/lib/api/ground-station/types";
import type { PickedStatusRadio } from "./status-radio";
import { tuningWarning } from "./labels";

/** The saved link setting in a `/api/video/config` body, or null when the
 * agent could not read its own config. The running trio is not used: an
 * adaptive step or an earlier sweep may have moved it. */
export function savedLinkSetting(config: VideoConfigView): CalSavedSetting | null {
  if (!config.radio) return null;
  const { mcs_index, fec_k, fec_n } = config.radio;
  return {
    trio: { mcs: mcs_index, fecK: fec_k, fecN: fec_n },
    adaptive: (config.adaptive.adaptive_bitrate_enabled ?? config.adaptive.available) === true,
  };
}

export function useRadioCalibration(
  agentUrl: string | null,
  apiKey: string | null,
  receiverRef: RefObject<PickedStatusRadio>,
) {
  const t = useTranslations("hardware.radio");

  // Memoized: the wizard holds a run across parent renders, and every
  // heartbeat re-renders the page.
  const agentApi = useCallback(() => {
    const api = groundStationApiFromAgent(agentUrl, apiKey);
    if (!api) throw new AgentWriteRefusal(t("noAgent"));
    return api;
  }, [agentUrl, apiKey, t]);

  /** A write the agent answered but did not fully carry out is a failure: the
   * sweep would score a setting the radio never took. */
  const applied = useCallback(
    async (write: Promise<VideoConfigResponse>): Promise<void> => {
      const { warnings } = await write;
      if (warnings?.length) throw new AgentWriteRefusal(tuningWarning(t, warnings));
    },
    [t],
  );

  const calibrationReadSaved = useCallback(async (): Promise<CalSavedSetting> => {
    const saved = savedLinkSetting(await agentApi().getVideoConfig());
    if (!saved) throw new AgentWriteRefusal(t("calibration.configUnreadable"));
    return saved;
  }, [agentApi, t]);

  // Sweep the drone's own trio; setFec + setMcs are applied in sequence (the
  // agent persists each) and the wizard's settle window covers the respawns.
  const calibrationSweep = useCallback(
    async (trio: CalTrio): Promise<void> => {
      const api = agentApi();
      await applied(api.setFec(trio.fecK, trio.fecN));
      await applied(api.setMcs(trio.mcs));
    },
    [agentApi, applied],
  );

  const calibrationRestore = useCallback(
    async (saved: CalSavedSetting): Promise<void> => {
      await calibrationSweep(saved.trio);
      // A manual trio turns automatic tuning off, so it goes back on last.
      if (saved.adaptive) await applied(agentApi().setAdaptive(true));
    },
    [agentApi, applied, calibrationSweep],
  );

  const calibrationMeasure = useCallback((): CalMeasurement => {
    const { radio: r, updatedAt } = receiverRef.current;
    return {
      // The row's own write stamp: the engine only scores snapshots written
      // after the trio under test was applied.
      sampledAtMs: r ? updatedAt : null,
      lossPercent: r?.lossPercent ?? null,
      // The receiver's unrecoverable-block counter is the decode-side fail
      // signal: scored from confirmed reception, never the transmitter's
      // own tx_bytes (an advancing TX counter is not proof of a live link).
      fecFailed: r?.fecLost ?? null,
      validRxPacketsPerS: r?.validRxPacketsPerS ?? null,
      bitrateKbps: r?.bitrateKbps ?? null,
      rssiDbm: r?.rssiDbm ?? null,
    };
  }, [receiverRef]);

  return { calibrationReadSaved, calibrationSweep, calibrationRestore, calibrationMeasure };
}
