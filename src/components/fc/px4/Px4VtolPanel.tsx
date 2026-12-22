"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Plane, ArrowLeftRight, ShieldAlert } from "lucide-react";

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

// Verified against PX4 VTOL params (vtol_att_control / standard / tiltrotor).
const CORE: ParamRowField[] = [
  { param: "VT_TYPE", label: "VTOL Type" },
  { param: "VT_F_TRANS_DUR", label: "Front Transition Dur (s)", min: 0.1, max: 20, step: 0.1 },
  { param: "VT_B_TRANS_DUR", label: "Back Transition Dur (s)", min: 0.1, max: 20, step: 0.1 },
  { param: "VT_F_TRANS_THR", label: "Front Transition Throttle", min: 0, max: 1, step: 0.01 },
  { param: "VT_ARSP_BLEND", label: "Airspeed Blend (m/s)", min: 0, max: 30, step: 0.5 },
  { param: "VT_ARSP_TRANS", label: "Airspeed Transition (m/s)", min: 0, max: 30, step: 0.5 },
  { param: "VT_TRANS_TIMEOUT", label: "Transition Timeout (s)", min: 0.1, max: 30, step: 0.5 },
  { param: "VT_TRANS_MIN_TM", label: "Min Transition Time (s)", min: 0, max: 20, step: 0.5 },
];

const QUADCHUTE: ParamRowField[] = [
  { param: "VT_FW_MIN_ALT", label: "Quad-chute Min Alt (m)", min: 0, max: 200, step: 1 },
  { param: "VT_FW_QC_P", label: "Quad-chute Max Pitch (deg)", min: 0, max: 180, step: 1 },
  { param: "VT_FW_QC_R", label: "Quad-chute Max Roll (deg)", min: 0, max: 180, step: 1 },
  { param: "VT_QC_ALT_LOSS", label: "Quad-chute Alt Loss (m)", min: 0, max: 200, step: 1 },
];

const TILTROTOR: ParamRowField[] = [
  { param: "VT_TILT_MC", label: "Tilt in Hover", min: 0, max: 1, step: 0.01 },
  { param: "VT_TILT_TRANS", label: "Tilt in Transition", min: 0, max: 1, step: 0.01 },
  { param: "VT_TILT_FW", label: "Tilt in Forward Flight", min: 0, max: 1, step: 0.01 },
  { param: "VT_TRANS_P2_DUR", label: "Transition Phase-2 Dur (s)", min: 0.1, max: 5, step: 0.1 },
  { param: "VT_BT_TILT_DUR", label: "Back-transition Tilt Dur (s)", min: 0.1, max: 10, step: 0.1 },
];

const STANDARD: ParamRowField[] = [
  { param: "VT_FWD_THRUST_EN", label: "Forward Thrust in Hover" },
  { param: "VT_FWD_THRUST_SC", label: "Forward Thrust Scale", min: 0, max: 5, step: 0.1 },
  { param: "VT_B_TRANS_RAMP", label: "Back-transition Ramp (s)", min: 0, max: 20, step: 0.5 },
  { param: "VT_PSHER_SLEW", label: "Pusher Slew Rate (1/s)", min: 0, max: 5, step: 0.05 },
];

const ALL_FIELDS = [...CORE, ...QUADCHUTE, ...TILTROTOR, ...STANDARD];

export function Px4VtolPanel() {
  const tr = useTranslations("fcPanels.px4VtolPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("px4-vtol");
  const [showTilt, setShowTilt] = useState(false);
  const [showStd, setShowStd] = useState(false);
  const [showQc, setShowQc] = useState(false);

  const paramNames = useMemo(() => ALL_FIELDS.map((f) => f.param), []);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, optionalParams: paramNames, panelId: "px4-vtol" });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const { isHardBlocked, hardBlockMessage } = useArmedLock();

  // Staged geometry edits stay unsaved while the vehicle may be armed.

  const geometryBlocked = isHardBlocked && [...dirtyParams].some(isFrameGeometryParam);
  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} labelWidth={220}
      locked={isHardBlocked && isFrameGeometryParam(f.param)} lockedReason={hardBlockMessage} />
  );

  const collapsible = (title: string, icon: React.ReactNode, open: boolean, toggle: () => void, fields: ParamRowField[]) => (
    <div className="border border-border-default bg-bg-secondary">
      <button onClick={toggle} className="flex items-center gap-2 w-full px-4 py-3 text-left cursor-pointer hover:bg-bg-tertiary/50">
        {icon}<h2 className="text-sm font-medium text-text-primary">{title}</h2>
        <span className="text-[10px] text-text-tertiary ml-auto">{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="px-4 pb-4 space-y-3">{fields.map(renderField)}</div>}
    </div>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("vtolTransition")} subtitle={tr("px4VTOLTypeTransitionTiming")}
          icon={<ArrowLeftRight size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        <div className="border border-border-default bg-bg-secondary p-4">
          <div className="flex items-center gap-2 mb-3"><ArrowLeftRight size={14} className="text-accent-primary" /><h2 className="text-sm font-medium text-text-primary">{tr("transition")}</h2></div>
          <div className="space-y-3">{CORE.map(renderField)}</div>
        </div>

        {collapsible("Quad-Chute (FW → MC safety)", <ShieldAlert size={14} className="text-accent-primary" />, showQc, () => setShowQc((v) => !v), QUADCHUTE)}
        {collapsible("Tiltrotor", <Plane size={14} className="text-accent-primary" />, showTilt, () => setShowTilt((v) => !v), TILTROTOR)}
        {collapsible("Standard VTOL (pusher)", <Plane size={14} className="text-accent-primary" />, showStd, () => setShowStd((v) => !v), STANDARD)}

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
