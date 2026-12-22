"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Wand2, AlertTriangle } from "lucide-react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedDrone, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";
import { AgentSetupStep } from "../calibration/AgentSetupStep";
import { useAgentFcSetup } from "@/lib/fc-setup/use-fc-setup";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

// Verified against PX4 v1.16.2 parameters.json.
const MC_FIELDS: ParamRowField[] = [
  { param: "MC_AT_EN", label: "Autotune Module" },
  { param: "MC_AT_START", label: "Start Autotune" },
  { param: "MC_AT_APPLY", label: "Apply Gains" },
  { param: "MC_AT_RISE_TIME", label: "Rise Time (s)", min: 0.01, max: 0.5, step: 0.01 },
  { param: "MC_AT_SYSID_AMP", label: "SysID Amplitude", min: 0.1, max: 6, step: 0.1 },
];

const FW_FIELDS: ParamRowField[] = [
  { param: "FW_AT_START", label: "Start Autotune" },
  { param: "FW_AT_APPLY", label: "Apply Gains" },
  { param: "FW_AT_AXES", label: "Tuning Axes (bitmask)", min: 1, max: 7, step: 1 },
  { param: "FW_AT_MAN_AUX", label: "RC Trigger Channel" },
  { param: "FW_AT_SYSID_AMP", label: "SysID Amplitude", min: 0.1, max: 6, step: 0.1 },
  { param: "FW_AT_SYSID_F0", label: "Start Frequency (Hz)", min: 0.1, max: 30, step: 0.1 },
  { param: "FW_AT_SYSID_F1", label: "End Frequency (Hz)", min: 0.1, max: 30, step: 0.1 },
  { param: "FW_AT_SYSID_TIME", label: "Maneuver Time (s)", min: 5, max: 120, step: 1 },
  { param: "FW_AT_SYSID_TYPE", label: "Signal Type" },
];

export function Px4AutotunePanel() {
  const tr = useTranslations("fcPanels.px4AutotunePanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const selectedDrone = useDroneManager(selectSelectedDrone);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("px4-autotune");

  // A plane tunes its fixed-wing rates; a multicopter its MC rates; a VTOL does
  // both (multirotor hover + fixed-wing cruise).
  const vehicleClass = selectedDrone?.vehicleInfo?.vehicleClass;
  const isFixedWing = vehicleClass === "plane";
  const isVtol = vehicleClass === "vtol";
  // Memoize so the field set (and thus paramNames) keeps a stable reference —
  // an unstable paramNames would re-fetch every render.
  const fields = useMemo(
    () => (isFixedWing ? FW_FIELDS : isVtol ? [...MC_FIELDS, ...FW_FIELDS] : MC_FIELDS),
    [isFixedWing, isVtol],
  );

  const paramNames = useMemo(() => fields.map((f) => f.param), [fields]);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, panelId: "px4-autotune" });

  const connected = !!selectedProtocol;
  const setup = useAgentFcSetup(selectedDroneId);
  const hasDirty = dirtyParams.size > 0;

  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} />
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("autotune")} subtitle={`PX4 ${isFixedWing ? "fixed-wing" : isVtol ? "multicopter + fixed-wing" : "multicopter"} auto-tuning`}
          icon={<Wand2 size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        {/* On an agent-connected drone the setup engine's `air` autotune step
            runs the tune (the pilot holds position); the parameter trigger
            below is the direct-connect path. */}
        <AgentSetupStep setup={setup} wizard="air" step="autotune">
        <div className="flex items-start gap-2 border border-status-warning/40 bg-status-warning/5 p-3">
          <AlertTriangle size={14} className="text-status-warning mt-0.5 shrink-0" />
          <p className="text-[11px] text-text-secondary">
            Autotune injects test signals in flight. Fly in a stable mode with room to maneuver, set
            &ldquo;Start Autotune&rdquo; to enabled, save, then arm. Keep &ldquo;Apply Gains&rdquo; on
            &ldquo;after disarm&rdquo; unless you understand in-air application.
          </p>
        </div>

        <div className="border border-border-default bg-bg-secondary p-4">
          <div className="flex items-center gap-2 mb-3"><Wand2 size={14} className="text-accent-primary" /><h2 className="text-sm font-medium text-text-primary">{tr("autotuneSettings")}</h2></div>
          <div className="space-y-3">{fields.map(renderField)}</div>
        </div>

        <PanelSaveBar
          onSave={handleSave}
          saving={saving}
          saveDisabled={!hasDirty || !connected}
          onRevert={handleRevert}
          revertDisabled={!hasDirty}
          showFlash={hasRamWrites}
          onFlash={handleFlash}
          flashing={flashing}
          showConnectHint={!connected}
          showUnsavedHint={hasDirty && connected}
        />
        </AgentSetupStep>
      </div>
    </div>
    </ArmedWarningBanner>
  );
}
