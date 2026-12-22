"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Compass, Layers } from "lucide-react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const GENERAL: ParamRowField[] = [
  { param: "AHRS_EKF_TYPE", label: "Primary Estimator" },
  { param: "EK3_ENABLE", label: "EKF3 Enable" },
  { param: "EK3_IMU_MASK", label: "IMU Mask", min: 0, max: 127, step: 1 },
  { param: "EK3_PRIMARY", label: "Primary Core", min: 0, max: 2, step: 1 },
];

const SOURCE_SET_1: ParamRowField[] = [
  { param: "EK3_SRC1_POSXY", label: "Position XY" },
  { param: "EK3_SRC1_VELXY", label: "Velocity XY" },
  { param: "EK3_SRC1_POSZ", label: "Position Z" },
  { param: "EK3_SRC1_VELZ", label: "Velocity Z" },
  { param: "EK3_SRC1_YAW", label: "Yaw" },
];

const SOURCE_SET_2: ParamRowField[] = [
  { param: "EK3_SRC2_POSXY", label: "Position XY" },
  { param: "EK3_SRC2_VELXY", label: "Velocity XY" },
  { param: "EK3_SRC2_POSZ", label: "Position Z" },
  { param: "EK3_SRC2_VELZ", label: "Velocity Z" },
  { param: "EK3_SRC2_YAW", label: "Yaw" },
];

const SOURCE_SET_3: ParamRowField[] = [
  { param: "EK3_SRC3_POSXY", label: "Position XY" },
  { param: "EK3_SRC3_VELXY", label: "Velocity XY" },
  { param: "EK3_SRC3_POSZ", label: "Position Z" },
  { param: "EK3_SRC3_VELZ", label: "Velocity Z" },
  { param: "EK3_SRC3_YAW", label: "Yaw" },
];

const OPTIONS: ParamRowField[] = [
  { param: "EK3_SRC_OPTIONS", label: "Source Options", min: 0, max: 1, step: 1 },
];

const NOISE: ParamRowField[] = [
  { param: "EK3_POSNE_M_NSE", label: "Horiz. Position Noise (m)", min: 0.1, max: 10, step: 0.1 },
  { param: "EK3_ALT_M_NSE", label: "Altitude Noise (m)", min: 0.1, max: 10, step: 0.1 },
  { param: "EK3_VELNE_M_NSE", label: "Horiz. Velocity Noise (m/s)", min: 0.05, max: 5, step: 0.05 },
  { param: "EK3_VELD_M_NSE", label: "Vertical Velocity Noise (m/s)", min: 0.05, max: 5, step: 0.05 },
  { param: "EK3_MAG_M_NSE", label: "Compass Noise", min: 0.01, max: 0.5, step: 0.01 },
];

const ALL_FIELDS = [
  ...GENERAL, ...SOURCE_SET_1, ...SOURCE_SET_2, ...SOURCE_SET_3, ...OPTIONS, ...NOISE,
] as const;

export function Ekf3Panel() {
  const tr = useTranslations("fcPanels.ekf3Panel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("ekf3");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const paramNames = useMemo(() => ALL_FIELDS.map((f) => f.param), []);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, panelId: "ekf3" });
  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} />
  );

  const section = (title: string, fields: ParamRowField[], hint?: string) => (
    <div className="border border-border-default bg-bg-secondary p-4">
      <div className="flex items-center gap-2 mb-3">
        <Compass size={14} className="text-accent-primary" />
        <h2 className="text-sm font-medium text-text-primary">{title}</h2>
      </div>
      {hint && <p className="text-[10px] text-text-tertiary mb-3">{hint}</p>}
      <div className="space-y-3">{fields.map(renderField)}</div>
    </div>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("ekf3Estimator")} subtitle={tr("extendedKalmanFilterSourceSets")}
          icon={<Compass size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        {section("General", GENERAL)}
        {section("Source Set 1", SOURCE_SET_1, "The default fusion sources for position, velocity, and yaw.")}

        <div className="border border-border-default bg-bg-secondary">
          <button onClick={() => setShowAdvanced((a) => !a)} className="flex items-center gap-2 w-full px-4 py-3 text-left cursor-pointer hover:bg-bg-tertiary/50">
            <Layers size={14} className="text-accent-primary" />
            <h2 className="text-sm font-medium text-text-primary">{tr("alternateSourceSetsAmpNoise")}</h2>
            <span className="text-[10px] text-text-tertiary ml-auto">{showAdvanced ? "▾" : "▸"}</span>
          </button>
          {showAdvanced && (
            <div className="px-4 pb-4 space-y-6">
              <div className="space-y-3 pt-2">{SOURCE_SET_2.map(renderField)}</div>
              <div className="space-y-3">{SOURCE_SET_3.map(renderField)}</div>
              <div className="space-y-3">{OPTIONS.map(renderField)}</div>
              <div className="space-y-3">{NOISE.map(renderField)}</div>
            </div>
          )}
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
      </div>
    </div>
    </ArmedWarningBanner>
  );
}
