"use client";

/**
 * @module hardware/radio/LinkTuning
 * @description Link tuning and calibration of a drone's video transmitter.
 * Every change goes to the drone's own agent; the calibration is scored from
 * the ground station that receives this drone.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { groundStationApiFromAgent, type GroundStationApi } from "@/lib/api/ground-station-api";
import type { RadioState } from "@/lib/api/ground-station/types";
import { useClockTick } from "@/lib/agent/freshness";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { useClockStore } from "@/stores/clock-store";
import { CalibrateLinkWizard } from "./CalibrateLinkWizard";
import { WfbTuningCard } from "./WfbTuningCard";
import { pickReceiverFromStatus } from "./status-radio";
import { useRadioCalibration } from "./use-radio-calibration";
import { useStatusRadioRows } from "./use-status-radio-rows";

interface LinkTuningProps {
  /** The drone being tuned. */
  nodeDeviceId: string | null;
  /** The drone's own agent connection. */
  agentUrl: string;
  apiKey: string | null;
  /** The drone's reported radio block. */
  radio: RadioState;
}

export function LinkTuning({ nodeDeviceId, agentUrl, apiKey, radio }: LinkTuningProps) {
  const t = useTranslations("hardware.radio");
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const [calibrateOpen, setCalibrateOpen] = useState(false);

  // The calibration loop reads the receiver's latest snapshot through a ref, so
  // a new heartbeat reaches a run in flight.
  const rows = useStatusRadioRows();
  useClockTick();
  const now = useClockStore((s) => s.now);
  const receiver = useMemo(() => pickReceiverFromStatus(rows, nodeDeviceId, now), [rows, nodeDeviceId, now]);
  const receiverRef = useRef(receiver);
  useEffect(() => {
    receiverRef.current = receiver;
  }, [receiver]);

  const { calibrationSweep, calibrationMeasure, calibrationLastGood } = useRadioCalibration(
    agentUrl,
    apiKey,
    receiverRef,
    radio.mcsIndex,
    radio.fecK,
    radio.fecN,
  );

  const guarded = <T,>(attempt: (api: GroundStationApi, force: boolean) => Promise<T>): Promise<T> =>
    withArmedOverride(async (force) => {
      const api = groundStationApiFromAgent(agentUrl, apiKey);
      if (!api) throw new Error(t("noAgent"));
      return attempt(api, force);
    });

  return (
    <>
      <WfbTuningCard
        fecK={radio.fecK}
        fecN={radio.fecN}
        mcsIndex={radio.mcsIndex}
        adaptiveBitrateEnabled={radio.adaptiveBitrateEnabled}
        recommendedTierName={radio.recommendedTierName}
        onApplyPreset={(preset) => guarded((api, force) => api.setPreset(preset, { force }))}
        onApplyFec={(k, n) => guarded((api, force) => api.setFec(k, n, { force }))}
        onApplyMcs={(mcs) => guarded((api, force) => api.setMcs(mcs, { force }))}
        onToggleAdaptive={(enabled) => guarded((api, force) => api.setAdaptive(enabled, { force }))}
        onCalibrate={() => setCalibrateOpen(true)}
      />
      <CalibrateLinkWizard
        open={calibrateOpen}
        onClose={() => setCalibrateOpen(false)}
        sweep={calibrationSweep}
        measure={calibrationMeasure}
        lastGood={calibrationLastGood}
        receiverName={receiver.hostname}
      />
      {armedOverrideDialog}
    </>
  );
}
