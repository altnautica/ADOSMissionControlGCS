"use client";

import { useState, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useTranslations } from "next-intl";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { usePanelParams } from "@/hooks/use-panel-params";
import { rssiPercent } from "../comms/telradio-helpers";
import { ParamSelect } from "../shared/ParamEnumSelect";
import { ParamNumberInput } from "../shared/ParamNumberInput";
import { PanelHeader } from "../shared/PanelHeader";
import { RcChannelBar } from "./RcChannelBar";
import { ReceiverBindingUI } from "./ReceiverBindingUI";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { BitmaskEditor } from "@/components/ui/bitmask-editor";
import { Save, Radio, HardDrive } from "lucide-react";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";

import {
  RC_CHANNEL_COUNT, CHANNEL_OPTIONS, RC_PROTOCOLS_BITMASK,
  RSSI_TYPE_OPTIONS, RC_REVERSAL, receiverParams,
} from "./receiver-constants";
import { SaveBarLabel } from "@/components/fc/shared/SaveBarLabel";

export function ReceiverPanel() {
  const tl = useTranslations("fcPanels.receiverPanel");
  const protocol = useDroneManager(selectSelectedProtocol);

  // Live RC data: re-read on every telemetry push and dropped once stale, so
  // the bars and the calibration capture never work from a frozen frame.
  const latestRc = useFreshTelemetry("rc");
  const channels = latestRc?.channels ?? Array.from({ length: RC_CHANNEL_COUNT }, () => 0);
  // Absent until an RC frame arrives. "RSSI 0" reads as a receiver reporting a
  // dead link, which is a stronger claim than having heard nothing yet.
  const rssi = latestRc?.rssi;

  // PX4 names reversal RCn_REV (-1/1) and has no RC_PROTOCOLS, RSSI_TYPE or
  // per-channel deadzone, so those rows are hidden there.
  const { firmwareType } = useFirmwareCapabilities();
  const isPx4 = firmwareType === "px4";
  const reversal = RC_REVERSAL[isPx4 ? "px4" : "ardupilot"];
  const paramNames = useMemo(() => receiverParams(isPx4), [isPx4]);

  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded,
    refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, panelId: "receiver" });
  const t = useTranslations("fcToasts.receiver");
  const { saving, save: handleSave, flashing, flash: handleFlash } = useParamPanelActions(
    { saveAllToRam, lastSaveError, commitToFlash, revertAll },
    { successMessage: t("receiverParamsSaved"), flashSuccessMessage: t("paramsWrittenToFlash") },
  );

  // ── Helpers to read/write params from flat Map ──────────────

  const getChannelMin = (i: number) => params.get(`RC${i + 1}_MIN`) ?? 1000;
  const getChannelMax = (i: number) => params.get(`RC${i + 1}_MAX`) ?? 2000;
  const getChannelTrim = (i: number) => params.get(`RC${i + 1}_TRIM`) ?? 1500;
  const getChannelReversed = (i: number) => reversal.isReversed(params.get(reversal.param(i + 1)));
  const getChannelDz = (i: number) => (isPx4 ? 0 : params.get(`RC${i + 1}_DZ`) ?? 30);

  // ── RC_PROTOCOLS bitmask ───────────────────────────────────

  const [protocolsEditOpen, setProtocolsEditOpen] = useState(false);
  const rcProtocols = params.get("RC_PROTOCOLS");
  const rcProtocolsValue = (rcProtocols ?? 0) >>> 0;
  const rcProtocolsLabel = useMemo(() => {
    const set: string[] = [];
    for (const [bit, label] of RC_PROTOCOLS_BITMASK) {
      if (rcProtocolsValue & (1 << bit)) set.push(label);
    }
    if (set.length === 0) return "None";
    return set.join(", ");
  }, [rcProtocolsValue]);

  // ── Save / Flash ───────────────────────────────────────────

  // ── RC data guard ─────────────────────────────────────────
  const hasRcData = latestRc != null && channels.some((c) => c > 0);

  // Primary axis channels from RCMAP
  const rollCh = params.get("RCMAP_ROLL");
  const pitchCh = params.get("RCMAP_PITCH");
  const yawCh = params.get("RCMAP_YAW");

  // ── RSSI percentage ────────────────────────────────────────

  // RC_CHANNELS.rssi runs 0-254; 255 means the receiver does not report it.
  const rssiPct = rssi === undefined ? null : rssiPercent(rssi);

  const hasDirty = dirtyParams.size > 0;

  if (!protocol) {
    return (<div className="flex-1 p-6"><div className="max-w-3xl space-y-4">
      <h2 className="text-sm font-semibold text-text-primary">{tl("rcReceiver")}</h2>
      <Card><p className="text-xs text-text-tertiary">{tl("connectToADroneTo")}</p></Card>
    </div></div>);
  }

  return (
    <ArmedWarningBanner>
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-3xl space-y-4">
        <PanelHeader
          title={tl("rcReceiver")}
          subtitle={tl("channelMappingCalibrationAndPer")}
          loading={loading}
          loadProgress={loadProgress}
          hasLoaded={hasLoaded}
          onRead={refresh}
          connected={!!protocol}
          error={error}
        >
          {hasDirty && (
            <span className="text-[10px] font-mono text-status-warning px-1.5 py-0.5 bg-status-warning/10 border border-status-warning/20">
              <SaveBarLabel k="unsavedChanges" />
            </span>
          )}
          <Button
            variant="primary"
            size="sm"
            icon={<Save size={12} />}
            loading={saving}
            disabled={!hasDirty}
            onClick={handleSave}
          >
            {tl("save")}
          </Button>
          {hasRamWrites && (
            <Button
              variant="secondary"
              size="sm"
              icon={<HardDrive size={12} />}
              loading={flashing} onClick={handleFlash}
            >
              <SaveBarLabel k="writeToFlash" />
            </Button>
          )}
        </PanelHeader>

        {/* ── Live RC Channels ──────────────────────────────── */}

        <Card title={tl("liveRCChannels")}>
          <div className="space-y-1.5">
            {channels.slice(0, RC_CHANNEL_COUNT).map((val, i) => (
              <RcChannelBar
                key={i}
                index={i}
                value={val}
                min={getChannelMin(i)}
                max={getChannelMax(i)}
                trim={getChannelTrim(i)}
                dz={getChannelDz(i)}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border-default">
            <Radio size={12} className="text-text-tertiary" />
            <span className="text-[10px] text-text-secondary">RSSI:</span>
            {rssiPct !== null ? (
              <>
                <span className="text-[10px] font-mono text-text-primary">{rssi}</span>
                <span className="text-[10px] text-text-tertiary">({Math.round(rssiPct)}%)</span>
              </>
            ) : (
              <span className="text-[10px] font-mono text-text-tertiary">
                {rssi === undefined ? "-- (no RC telemetry)" : "-- (not reported by the receiver)"}
              </span>
            )}
          </div>
        </Card>

        {/* ── Channel Mapping ──────────────────────────────── */}

        <Card title={tl("channelMapping")}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ParamSelect
              label={tl("roll")}
              value={params.get("RCMAP_ROLL")}
              loaded={hasLoaded}
              onChange={(v) => setLocalValue("RCMAP_ROLL", v)}
              options={CHANNEL_OPTIONS}
            />
            <ParamSelect
              label={tl("pitch")}
              value={params.get("RCMAP_PITCH")}
              loaded={hasLoaded}
              onChange={(v) => setLocalValue("RCMAP_PITCH", v)}
              options={CHANNEL_OPTIONS}
            />
            <ParamSelect
              label={tl("throttle")}
              value={params.get("RCMAP_THROTTLE")}
              loaded={hasLoaded}
              onChange={(v) => setLocalValue("RCMAP_THROTTLE", v)}
              options={CHANNEL_OPTIONS}
            />
            <ParamSelect
              label={tl("yaw")}
              value={params.get("RCMAP_YAW")}
              loaded={hasLoaded}
              onChange={(v) => setLocalValue("RCMAP_YAW", v)}
              options={CHANNEL_OPTIONS}
            />
          </div>
        </Card>

        {/* ── RC Protocol & RSSI ──────────────────────────── */}

        {!isPx4 && (
        <Card title={tl("rcProtocolRSSI")}>
          <div className="space-y-3">
            {/* RC_PROTOCOLS is a real bitmask: several protocols can be
                allowed at once and bit 0 means "All". A Select could only ever
                write one bit, and its option values were one bit position
                short of the parameter's encoding — picking "CRSF" wrote SRXL2
                and the FC stopped decoding the receiver after a reboot. */}
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wide text-text-secondary">
                RC_PROTOCOLS — Allowed RC Protocols (bitmask)
              </div>
              <button
                type="button"
                disabled={rcProtocols === undefined}
                onClick={() => setProtocolsEditOpen(true)}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs font-mono
                  text-text-primary border border-border-default hover:bg-bg-tertiary transition-colors cursor-pointer"
              >
                <span>{rcProtocols === undefined ? "—" : rcProtocolsLabel}</span>
                <span className="text-text-tertiary">{rcProtocols === undefined ? "" : rcProtocolsValue}</span>
              </button>
            </div>
            <p className="text-[10px] text-text-tertiary">
              {tl("bitmaskOfAllowedRCInput")}
            </p>
            <ParamSelect
              label={tl("rssiTYPERSSISource")}
              options={RSSI_TYPE_OPTIONS}
              value={params.get("RSSI_TYPE")}
              loaded={hasLoaded}
              onChange={(v) => setLocalValue("RSSI_TYPE", v)}
            />
          </div>
        </Card>
        )}

        {/* ── Per-Channel Settings ─────────────────────────── */}

        <Card title={tl("channelSettings")} padding={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border-default text-text-secondary">
                  <th className="px-3 py-2 text-left font-medium">CH</th>
                  <th className="px-3 py-2 text-left font-medium">{tl("min")}</th>
                  <th className="px-3 py-2 text-left font-medium">{tl("max")}</th>
                  <th className="px-3 py-2 text-left font-medium">{tl("trim")}</th>
                  {!isPx4 && <th className="px-3 py-2 text-left font-medium">DZ</th>}
                  <th className="px-3 py-2 text-left font-medium">{tl("rev")}</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: RC_CHANNEL_COUNT }, (_, i) => (
                  <tr key={i} className="border-b border-border-default last:border-0 hover:bg-bg-tertiary/50">
                    <td className="px-3 py-1.5 font-mono text-text-secondary">{i + 1}</td>
                    <td className="px-3 py-1.5">
                      <ParamNumberInput
                        value={params.get(`RC${i + 1}_MIN`)}
                        onStage={(v) => setLocalValue(`RC${i + 1}_MIN`, v)}
                        className="w-16 h-7 px-1.5 bg-bg-tertiary border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <ParamNumberInput
                        value={params.get(`RC${i + 1}_MAX`)}
                        onStage={(v) => setLocalValue(`RC${i + 1}_MAX`, v)}
                        className="w-16 h-7 px-1.5 bg-bg-tertiary border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <ParamNumberInput
                        value={params.get(`RC${i + 1}_TRIM`)}
                        onStage={(v) => setLocalValue(`RC${i + 1}_TRIM`, v)}
                        className="w-16 h-7 px-1.5 bg-bg-tertiary border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary"
                      />
                    </td>
                    {!isPx4 && (
                    <td className="px-3 py-1.5">
                      <ParamNumberInput
                        value={params.get(`RC${i + 1}_DZ`)}
                        onStage={(v) => setLocalValue(`RC${i + 1}_DZ`, v)}
                        className="w-14 h-7 px-1.5 bg-bg-tertiary border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary"
                      />
                    </td>
                    )}
                    <td className="px-3 py-1.5">
                      <Toggle
                        label=""
                        disabled={params.get(reversal.param(i + 1)) === undefined}
                        checked={getChannelReversed(i)}
                        onChange={(v) => setLocalValue(reversal.param(i + 1), reversal.encode(v))}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── Radio Calibration ────────────────────────────── */}

        <ReceiverBindingUI
          channels={channels}
          hasRcData={hasRcData}
          rollCh={rollCh}
          pitchCh={pitchCh}
          yawCh={yawCh}
          currentParams={params}
          onWritten={refresh}
        />
      </div>

      <BitmaskEditor
        open={protocolsEditOpen}
        onClose={() => setProtocolsEditOpen(false)}
        title={tl("rcPROTOCOLSAllowedRCProtocols")}
        bitmask={RC_PROTOCOLS_BITMASK}
        value={rcProtocolsValue}
        onApply={(next) => setLocalValue("RC_PROTOCOLS", next)}
      />
    </div>
    </ArmedWarningBanner>
  );
}
