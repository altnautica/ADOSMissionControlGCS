"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Plane, Wind } from "lucide-react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

// Values verified against PX4 v1.16.2 parameters.json.
const ROLL: ParamRowField[] = [
  { param: "FW_RR_P", label: "P", min: 0, max: 10, step: 0.005 },
  { param: "FW_RR_I", label: "I", min: 0, max: 10, step: 0.01 },
  { param: "FW_RR_D", label: "D", min: 0, max: 10, step: 0.005 },
  { param: "FW_RR_FF", label: "FF", min: 0, max: 10, step: 0.05 },
  { param: "FW_RR_IMAX", label: "IMAX", min: 0, max: 1, step: 0.05 },
];
const PITCH: ParamRowField[] = [
  { param: "FW_PR_P", label: "P", min: 0, max: 10, step: 0.005 },
  { param: "FW_PR_I", label: "I", min: 0, max: 10, step: 0.005 },
  { param: "FW_PR_D", label: "D", min: 0, max: 10, step: 0.005 },
  { param: "FW_PR_FF", label: "FF", min: 0, max: 10, step: 0.05 },
  { param: "FW_PR_IMAX", label: "IMAX", min: 0, max: 1, step: 0.05 },
];
const YAW: ParamRowField[] = [
  { param: "FW_YR_P", label: "P", min: 0, max: 10, step: 0.005 },
  { param: "FW_YR_I", label: "I", min: 0, max: 10, step: 0.01 },
  { param: "FW_YR_D", label: "D", min: 0, max: 10, step: 0.005 },
  { param: "FW_YR_FF", label: "FF", min: 0, max: 10, step: 0.05 },
  { param: "FW_YR_IMAX", label: "IMAX", min: 0, max: 1, step: 0.05 },
];
const TECS: ParamRowField[] = [
  { param: "FW_T_CLMB_MAX", label: "Max Climb Rate (m/s)", min: 1, max: 15, step: 0.5 },
  { param: "FW_T_SINK_MAX", label: "Max Sink Rate (m/s)", min: 1, max: 15, step: 0.5 },
  { param: "FW_T_SINK_MIN", label: "Min Sink Rate (m/s)", min: 1, max: 5, step: 0.5 },
  { param: "FW_T_SPDWEIGHT", label: "Speed Weight (0=alt, 2=speed)", min: 0, max: 2, step: 0.1 },
  { param: "FW_T_THR_DAMPING", label: "Throttle Damping", min: 0, max: 1, step: 0.01 },
  { param: "FW_T_THR_INTEG", label: "Throttle Integrator", min: 0, max: 1, step: 0.005 },
  { param: "FW_T_PTCH_DAMP", label: "Pitch Damping", min: 0, max: 2, step: 0.1 },
  { param: "FW_T_I_GAIN_PIT", label: "Pitch Integrator", min: 0, max: 2, step: 0.05 },
  { param: "FW_T_RLL2THR", label: "Bank → Throttle FF", min: 0, max: 20, step: 0.5 },
  { param: "FW_T_HRATE_FF", label: "Height-Rate FF", min: 0, max: 1, step: 0.05 },
  { param: "FW_T_VERT_ACC", label: "Max Vertical Accel (m/s²)", min: 1, max: 10, step: 0.5 },
  { param: "FW_PSP_OFF", label: "Pitch Setpoint Offset (deg)", min: -90, max: 90, step: 0.5 },
];

const ALL_FIELDS = [...ROLL, ...PITCH, ...YAW, ...TECS];

export function Px4FwTuningPanel() {
  const tr = useTranslations("fcPanels.px4FwTuningPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("px4-fw-tuning");

  const paramNames = useMemo(() => ALL_FIELDS.map((f) => f.param), []);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, panelId: "px4-fw-tuning" });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} slider labelWidth={220} />
  );

  const section = (title: string, icon: React.ReactNode, fields: ParamRowField[]) => (
    <div className="border border-border-default bg-bg-secondary p-4">
      <div className="flex items-center gap-2 mb-3">{icon}<h2 className="text-sm font-medium text-text-primary">{title}</h2></div>
      <div className="space-y-3">{fields.map(renderField)}</div>
    </div>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("fixedWingTuning")} subtitle={tr("px4FixedWingRateControllers")}
          icon={<Plane size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        {section("Roll Rate", <Plane size={14} className="text-accent-primary" />, ROLL)}
        {section("Pitch Rate", <Plane size={14} className="text-accent-primary" />, PITCH)}
        {section("Yaw Rate", <Plane size={14} className="text-accent-primary" />, YAW)}
        {section("TECS — Energy Control", <Wind size={14} className="text-accent-primary" />, TECS)}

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
      </div>
    </div>
    </ArmedWarningBanner>
  );
}
