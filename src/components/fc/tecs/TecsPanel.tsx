"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Wind, Navigation } from "lucide-react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

/** TECS — Total Energy Control System (speed + height → throttle + pitch). */
const TECS: ParamRowField[] = [
  { param: "TECS_CLMB_MAX", label: "Max Climb Rate (m/s)", min: 0.1, max: 20, step: 0.1 },
  { param: "TECS_SINK_MIN", label: "Min Sink Rate (m/s)", min: 0.1, max: 10, step: 0.1 },
  { param: "TECS_SINK_MAX", label: "Max Sink Rate (m/s)", min: 0, max: 20, step: 0.1 },
  { param: "TECS_TIME_CONST", label: "Time Constant (s)", min: 3, max: 10, step: 0.5 },
  { param: "TECS_THR_DAMP", label: "Throttle Damping", min: 0.1, max: 1, step: 0.1 },
  { param: "TECS_INTEG_GAIN", label: "Integrator Gain", min: 0, max: 0.5, step: 0.02 },
  { param: "TECS_SPDWEIGHT", label: "Speed Weight (0=height, 2=speed)", min: 0, max: 2, step: 0.1 },
  { param: "TECS_PTCH_DAMP", label: "Pitch Damping", min: 0.1, max: 1, step: 0.1 },
  { param: "TECS_RLL2THR", label: "Bank → Throttle FF", min: 0, max: 30, step: 1 },
];

/** L1 lateral navigation controller. */
const L1: ParamRowField[] = [
  { param: "NAVL1_PERIOD", label: "L1 Period (s)", min: 1, max: 60, step: 1 },
  { param: "NAVL1_DAMPING", label: "L1 Damping", min: 0.6, max: 1, step: 0.05 },
  { param: "NAVL1_XTRACK_I", label: "Cross-track Integrator", min: 0, max: 0.1, step: 0.01 },
  { param: "NAVL1_LIM_BANK", label: "Nav Bank Limit (deg)", min: 0, max: 89, step: 1 },
];

const ALL_FIELDS = [...TECS, ...L1];

export function TecsPanel() {
  const tr = useTranslations("fcPanels.tecsPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("tecs");

  const paramNames = useMemo(() => ALL_FIELDS.map((f) => f.param), []);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, panelId: "tecs" });
  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} slider labelWidth={240} />
  );

  const section = (title: string, icon: React.ReactNode, fields: ParamRowField[], hint: string) => (
    <div className="border border-border-default bg-bg-secondary p-4">
      <div className="flex items-center gap-2 mb-3">{icon}<h2 className="text-sm font-medium text-text-primary">{title}</h2></div>
      <p className="text-[10px] text-text-tertiary mb-3">{hint}</p>
      <div className="space-y-3">{fields.map(renderField)}</div>
    </div>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("tecsL1Tuning")} subtitle={tr("fixedWingTotalEnergyControl")}
          icon={<Wind size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        {section("TECS — Energy Control", <Wind size={14} className="text-accent-primary" />, TECS,
          "Couples airspeed and altitude to throttle and pitch. Speed weight balances holding speed vs. holding height.")}
        {section("L1 — Lateral Navigation", <Navigation size={14} className="text-accent-primary" />, L1,
          "Controls how tightly the plane tracks its path. Lower L1 period = tighter turns; raise it if the plane oscillates.")}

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
