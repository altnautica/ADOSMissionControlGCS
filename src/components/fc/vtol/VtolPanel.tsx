"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Plane } from "lucide-react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { isFrameGeometryParam } from "../shared/frame-geometry-params";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const GENERAL: ParamRowField[] = [
  { param: "Q_ENABLE", label: "QuadPlane Enable" },
  { param: "Q_FRAME_CLASS", label: "Frame Class" },
  { param: "Q_FRAME_TYPE", label: "Frame Type" },
];

const TRANSITION: ParamRowField[] = [
  { param: "Q_TRANSITION_MS", label: "Transition Time (ms)", min: 0, max: 30000, step: 100 },
  { param: "Q_TRANS_DECEL", label: "Transition Decel (m/s²)", min: 0.5, max: 10, step: 0.1 },
  { param: "Q_ASSIST_SPEED", label: "Assist Speed (m/s)", min: 0, max: 30, step: 0.5 },
  { param: "Q_ASSIST_ANGLE", label: "Assist Angle (deg)", min: 0, max: 90, step: 1 },
  { param: "Q_ASSIST_ALT", label: "Assist Altitude (m)", min: 0, max: 120, step: 1 },
];

const TILT: ParamRowField[] = [
  { param: "Q_TILT_MASK", label: "Tilt Motor Mask", min: 0, max: 255, step: 1 },
  { param: "Q_TILT_TYPE", label: "Tilt Type" },
  { param: "Q_TILT_MAX", label: "Max Tilt Angle (deg)", min: 0, max: 90, step: 1 },
  { param: "Q_TILT_RATE_UP", label: "Tilt Rate Up (deg/s)", min: 0, max: 300, step: 1 },
  { param: "Q_TILT_RATE_DN", label: "Tilt Rate Down (deg/s)", min: 0, max: 300, step: 1 },
];

const TAILSIT: ParamRowField[] = [
  { param: "Q_TAILSIT_ENABLE", label: "Tailsitter Enable" },
  { param: "Q_TAILSIT_ANGLE", label: "Transition Angle (deg)", min: 5, max: 80, step: 1 },
  { param: "Q_TAILSIT_INPUT", label: "Input Mask" },
  { param: "Q_TAILSIT_MOTMX", label: "Motor Mask", min: 0, max: 255, step: 1 },
];

const ALL_FIELDS = [...GENERAL, ...TRANSITION, ...TILT, ...TAILSIT];

export function VtolPanel() {
  const tr = useTranslations("fcPanels.vtolPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("vtol");
  const [showTilt, setShowTilt] = useState(false);
  const [showTailsit, setShowTailsit] = useState(false);

  const paramNames = useMemo(() => ALL_FIELDS.map((f) => f.param), []);
  // All Q_* are optional: a plain quadplane has no tilt params, a tiltrotor no
  // tailsitter params — a missing one should leave the panel usable.
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, optionalParams: paramNames, panelId: "vtol" });
  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const { isHardBlocked, hardBlockMessage } = useArmedLock();

  // Staged geometry edits stay unsaved while the vehicle may be armed.

  const geometryBlocked = isHardBlocked && [...dirtyParams].some(isFrameGeometryParam);
  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page}
      locked={isHardBlocked && isFrameGeometryParam(f.param)} lockedReason={hardBlockMessage} />
  );

  const section = (title: string, fields: ParamRowField[]) => (
    <div className="border border-border-default bg-bg-secondary p-4">
      <div className="flex items-center gap-2 mb-3">
        <Plane size={14} className="text-accent-primary" />
        <h2 className="text-sm font-medium text-text-primary">{title}</h2>
      </div>
      <div className="space-y-3">{fields.map(renderField)}</div>
    </div>
  );

  const collapsible = (title: string, open: boolean, toggle: () => void, fields: ParamRowField[]) => (
    <div className="border border-border-default bg-bg-secondary">
      <button onClick={toggle} className="flex items-center gap-2 w-full px-4 py-3 text-left cursor-pointer hover:bg-bg-tertiary/50">
        <Plane size={14} className="text-accent-primary" />
        <h2 className="text-sm font-medium text-text-primary">{title}</h2>
        <span className="text-[10px] text-text-tertiary ml-auto">{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="px-4 pb-4 space-y-3">{fields.map(renderField)}</div>}
    </div>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("quadplaneVTOL")} subtitle={tr("frameTransitionAndTiltTailsitter")}
          icon={<Plane size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        {section("General", GENERAL)}
        {section("Transition & Assist", TRANSITION)}
        {collapsible("Tilt-Rotor", showTilt, () => setShowTilt((v) => !v), TILT)}
        {collapsible("Tailsitter", showTailsit, () => setShowTailsit((v) => !v), TAILSIT)}

        <PanelSaveBar
          onSave={handleSave}
          saving={saving}
          saveDisabled={!hasDirty || !connected || geometryBlocked}
          saveTitle={geometryBlocked ? hardBlockMessage : undefined}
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
