"use client";

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { confirmArmedParamWrite, describeParamBatch, writeParamBatch, type ParamBatchEntry } from "@/lib/fc/param-write";
import { setupText } from "@/lib/fc-setup/strings";
import { Button } from "@/components/ui/button";
import { CalibrationStep, type StepTone } from "./CalibrationStep";
import { RcChannelBar, RcCalSummaryTable } from "./RcChannelBar";
import { MIN_TRAVEL_US, RC_CHANNEL_COUNT, rcCalibrationEntries, stickAxes, type CurrentValues, type RcChannelCapture } from "./rc-calibration-entries";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useVehicleParams } from "../workbench/use-vehicle-params";

/** Rows shown before the receiver reported more. */
const MIN_ROWS = 4;
/** Channels the center reset writes. */
const TRIM_RESET_CHANNELS = 8;
const RC_PWM_MIN = 800;
const RC_PWM_MAX = 2200;
/** RC_CHANNELS marks a channel it does not carry with 0 or this. */
const NO_CHANNEL = 65535;
const RC_CENTER_TOLERANCE = 100;
const RC_CENTER_VALUE = 1500;
const NOT_KNOWN: CurrentValues = new Map<string, number>();

const isPulse = (us: number | undefined): us is number => us !== undefined && us > 0 && us < NO_CHANNEL;

type RcCalStep = "idle" | "center" | "move" | "confirm" | "saving" | "done" | "error";
/** The steps that ask the pilot to do something, as the keys of their instructions. */
const INSTRUCTIONS: Partial<Record<RcCalStep, string>> = { center: "centerSticks", move: "moveSticks", confirm: "centerAgain" };

function defaultCaptures(): RcChannelCapture[] {
  return Array.from({ length: RC_CHANNEL_COUNT }, () => ({ min: RC_PWM_MAX, max: RC_PWM_MIN, trim: RC_CENTER_VALUE }));
}

interface RcCalibrationWizardProps {
  connected: boolean;
  /** Called after any write reached the vehicle, so the host can re-read. */
  onWritten?: () => void;
}

export function RcCalibrationWizard({ connected, onWritten }: RcCalibrationWizardProps) {
  const tr = useTranslations("fcPanels.rcCalibrationWizard");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const { firmwareType, vehicleClass } = useFirmwareCapabilities();
  const current = useVehicleParams().values ?? NOT_KNOWN;
  const liveRc = useFreshTelemetry("rc");
  const { toast } = useToast();
  const t = useTranslations("fcToasts.calibration");
  const tBatch = useTranslations("panelCommit.batch");

  const [step, setStep] = useState<RcCalStep>("idle");
  const [captures, setCaptures] = useState<RcChannelCapture[]>(defaultCaptures);
  const [errorMsg, setErrorMsg] = useState("");
  const [doneMsg, setDoneMsg] = useState("");
  const [showTrimReset, setShowTrimReset] = useState(false);
  const [trimResetting, setTrimResetting] = useState(false);
  const capturesRef = useRef(captures);
  capturesRef.current = captures;

  const latestRc = useMemo(() => liveRc?.channels ?? [], [liveRc]);
  const axes = useMemo(() => stickAxes(current, vehicleClass), [current, vehicleClass]);
  const labels = useMemo(() => {
    let aux = 0;
    return Array.from({ length: RC_CHANNEL_COUNT }, (_, i) => {
      const axis = axes.get(i + 1);
      return axis ? tr(axis) : tr("aux", { n: ++aux });
    });
  }, [axes, tr]);
  // A receiver that stops reporting must not take the captured rows with it.
  const rows = Math.max(
    MIN_ROWS,
    latestRc.slice(0, RC_CHANNEL_COUNT).findLastIndex(isPulse) + 1,
    captures.findLastIndex((ch) => ch.max >= ch.min) + 1,
  );

  // MSP firmwares have no RCn_MIN/MAX/TRIM.
  const unavailable = firmwareType === "inav" || firmwareType === "betaflight";

  useEffect(() => {
    if (step !== "move") return;
    setCaptures((prev) => {
      const next = [...prev];
      let changed = false;
      for (let i = 0; i < RC_CHANNEL_COUNT; i++) {
        const val = latestRc[i];
        if (!isPulse(val)) continue;
        const ch = { ...next[i] };
        if (val < ch.min) { ch.min = val; changed = true; }
        if (val > ch.max) { ch.max = val; changed = true; }
        next[i] = ch;
      }
      return changed ? next : prev;
    });
  }, [step, latestRc]);

  const handleStart = useCallback(() => { setStep("center"); setCaptures(defaultCaptures()); setErrorMsg(""); }, []);

  const handleCenterConfirm = useCallback(() => {
    // A switch has no center and the throttle may rest at the bottom, so only the self-centering sticks are checked.
    const offCenter = [...axes].filter(([channel, axis]) => {
      const val = latestRc[channel - 1];
      return axis !== "throttle" && isPulse(val) && Math.abs(val - RC_CENTER_VALUE) > RC_CENTER_TOLERANCE;
    }).map(([channel]) => channel);
    if (offCenter.length > 0) { toast(t("rcChannelsNotCentered", { channels: offCenter.join(", ") }), "error"); return; }
    setCaptures((prev) => prev.map((ch, i) => {
      const val = latestRc[i];
      return isPulse(val) ? { ...ch, trim: val } : ch;
    }));
    setStep("move");
  }, [axes, latestRc, toast, t]);

  const handleMoveComplete = useCallback(() => {
    const caps = capturesRef.current;
    const narrow = [...axes.keys()].filter((channel) => caps[channel - 1].max - caps[channel - 1].min < MIN_TRAVEL_US);
    if (narrow.length > 0) { toast(t("rcChannelsNarrowRange", { channels: narrow.join(", ") }), "error"); return; }
    setStep("confirm");
  }, [axes, toast, t]);

  /**
   * Write a batch after the armed guard, and report only what the vehicle
   * accepted. `failed` carries the failure text, null when everything landed.
   */
  const writeBatch = useCallback(async (entries: ParamBatchEntry[]): Promise<{ failed: string | null; message: string; level: "success" | "info" | "error" }> => {
    const protocol = selectedProtocol;
    const droneId = selectedDroneId;
    if (!protocol || !droneId) return { failed: t("notConnected"), message: t("notConnected"), level: "error" };
    const confirmed = await confirmArmedParamWrite(droneId, "rc-calibration", entries.map((e) => e.name));
    if (!confirmed) return { failed: t("cancelledArmed"), message: t("cancelledArmed"), level: "error" };
    const outcome = await writeParamBatch(protocol, entries, "rc-calibration");
    if (outcome.written.size > 0) onWritten?.();
    const { message, level, failures } = describeParamBatch(outcome, tBatch);
    if (failures.length > 0) return { failed: t("rcBatchFailed", { message, params: failures.join(", ") }), message, level: "error" };
    if (outcome.flash === "failed") return { failed: message, message, level: "error" };
    return { failed: null, message, level };
  }, [selectedProtocol, selectedDroneId, onWritten, t]);

  const handleSave = useCallback(async () => {
    const entries = rcCalibrationEntries(capturesRef.current, current);
    if (entries.length === 0) {
      setStep("error"); setErrorMsg(tr("nothingMoved"));
      return;
    }
    setStep("saving");
    try {
      const { failed, message, level } = await writeBatch(entries);
      if (failed) { setStep("error"); setErrorMsg(failed); toast(failed, "error"); return; }
      setStep("done"); setDoneMsg(message); toast(message, level);
    } catch { setStep("error"); setErrorMsg(t("rcWriteFailed")); toast(t("rcWriteFailed"), "error"); }
  }, [current, writeBatch, toast, t, tr]);

  const handleCancel = useCallback(() => { setStep("idle"); setCaptures(defaultCaptures()); setErrorMsg(""); }, []);

  const handleResetTrims = useCallback(async () => {
    setTrimResetting(true);
    try {
      const entries = Array.from({ length: TRIM_RESET_CHANNELS }, (_, i) => {
        const name = `RC${i + 1}_TRIM`;
        return { name, value: RC_CENTER_VALUE, oldValue: current.get(name) };
      });
      const { failed, message, level } = await writeBatch(entries);
      toast(failed ?? message, failed ? "error" : level);
    } catch { toast(t("rcTrimResetFailed"), "error"); }
    finally { setTrimResetting(false); setShowTrimReset(false); }
  }, [current, writeBatch, toast, t]);

  const statuses: Record<RcCalStep, [text: string, tone: StepTone]> = {
    idle: [tr("ready"), "neutral"],
    center: [tr("stepOf", { n: 1 }), "info"],
    move: [tr("stepOf", { n: 2 }), "info"],
    confirm: [tr("stepOf", { n: 3 }), "warning"],
    saving: [tr("saving"), "info"],
    done: [tr("complete"), "success"],
    error: [tr("failed"), "error"],
  };
  const [status, tone] = statuses[step];
  const showCaptures = step === "move" || step === "confirm" || step === "done";

  if (unavailable) {
    return (
      <CalibrationStep title={setupText("setup.radio.title")}>
        <p className="text-xs text-text-secondary">{tr("notOnFirmware")}</p>
      </CalibrationStep>
    );
  }

  return (
    <CalibrationStep title={setupText("setup.radio.title")} description={tr("calibrateRCTransmitterStickEndpoints")} status={status} tone={tone} busy={INSTRUCTIONS[step] !== undefined || step === "saving"}>
      {step === "idle" && (
        <div className="rounded-md bg-bg-tertiary/50 px-3 py-2.5">
          <p className="text-2xs font-medium text-text-secondary mb-1.5">{tr("beforeYouStart")}</p>
          <ol className="space-y-1">
            <li className="text-2xs text-text-tertiary flex gap-1.5"><span className="text-text-secondary shrink-0">1.</span>{tr("turnOnRCTransmitterAnd")}</li>
            <li className="text-2xs text-text-tertiary flex gap-1.5"><span className="text-text-secondary shrink-0">2.</span>{tr("ensureAllTrimsOnTransmitter")}</li>
            <li className="text-2xs text-text-tertiary flex gap-1.5"><span className="text-text-secondary shrink-0">3.</span>{tr("youWillNeedToMove")}</li>
          </ol>
        </div>
      )}

      {INSTRUCTIONS[step] !== undefined && (
        <div className="rounded-md bg-bg-tertiary/50 px-3 py-2.5">
          <p className="text-xs font-medium text-text-primary">{tr(`${INSTRUCTIONS[step]}.title`)}</p>
          <p className="mt-0.5 text-xs text-text-secondary">{tr(`${INSTRUCTIONS[step]}.text`)}</p>
        </div>
      )}

      {step !== "idle" && (
        <div className="space-y-1.5">
          {captures.slice(0, rows).map((ch, i) => (
            <RcChannelBar key={i} label={labels[i]} channel={i + 1} value={latestRc[i] ?? 0}
              capturedMin={ch.min} capturedMax={ch.max} capturedTrim={ch.trim} showCaptures={showCaptures} />
          ))}
        </div>
      )}

      {(step === "confirm" || step === "done") && <RcCalSummaryTable captures={captures.slice(0, rows)} channelLabels={labels} />}

      {step === "done" && <p className="text-2xs text-status-success">{doneMsg}</p>}
      {isHardBlocked && <p className="text-2xs text-status-warning">{hardBlockMessage}</p>}
      {step === "error" && <p className="text-2xs text-status-error">{errorMsg}</p>}
      {step === "saving" && <p className="text-2xs text-text-tertiary">{tr("writingRCParametersToFlight")}</p>}

      {showTrimReset && (
        <div className="rounded-md bg-status-warning/10 px-3 py-2.5">
          <p className="text-2xs font-medium text-status-warning mb-1.5">{tr("confirmTrimReset")}</p>
          <p className="text-2xs text-text-tertiary mb-2">{tr("trimResetExplain")}</p>
          <div className="flex gap-2">
            <Button variant="danger" size="sm" onClick={handleResetTrims} loading={trimResetting} disabled={trimResetting || isHardBlocked}>{tr("resetAllTrims")}</Button>
            <Button variant="secondary" size="sm" onClick={() => setShowTrimReset(false)} disabled={trimResetting}>{tr("cancel")}</Button>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        {step === "idle" && (<><Button variant="primary" size="sm" onClick={handleStart} disabled={!connected || isHardBlocked}>{tr("start")}</Button>
          <Button variant="secondary" size="sm" onClick={() => setShowTrimReset(true)} disabled={!connected || showTrimReset || isHardBlocked}>{tr("resetTrims")}</Button></>)}
        {step === "center" && (<><Button variant="primary" size="sm" onClick={handleCenterConfirm}>{tr("next")}</Button>
          <Button variant="danger" size="sm" onClick={handleCancel}>{tr("cancel")}</Button></>)}
        {step === "move" && (<><Button variant="primary" size="sm" onClick={handleMoveComplete}>{tr("next")}</Button>
          <Button variant="danger" size="sm" onClick={handleCancel}>{tr("cancel")}</Button></>)}
        {step === "confirm" && (<><Button variant="primary" size="sm" onClick={handleSave} disabled={isHardBlocked}>{tr("save")}</Button>
          <Button variant="danger" size="sm" onClick={handleCancel}>{tr("cancel")}</Button></>)}
        {step === "saving" && <Button variant="secondary" size="sm" loading disabled>{tr("saving")}</Button>}
        {(step === "done" || step === "error") && <Button variant="primary" size="sm" onClick={handleStart}>{step === "done" ? tr("again") : tr("retry")}</Button>}
      </div>
    </CalibrationStep>
  );
}
