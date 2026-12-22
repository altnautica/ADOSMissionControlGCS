"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Waves, Gamepad2, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { withPreviousNames } from "@/lib/fc/param-renames";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";


const DEPTH: ParamRowField[] = [
  { param: "PSC_D_POS_P", label: "Position Z P", step: 0.05 },
  { param: "PSC_D_VEL_P", label: "Velocity Z P", step: 0.1 },
  { param: "PSC_D_VEL_I", label: "Velocity Z I", step: 0.01 },
  { param: "PSC_D_ACC_P", label: "Accel Z P", step: 0.005 },
  { param: "PSC_D_ACC_I", label: "Accel Z I", step: 0.005 },
  { param: "PSC_D_ACC_D", label: "Accel Z D", step: 0.001 },
  { param: "SURFACE_DEPTH", label: "Surface Depth (cm)", min: -100, max: 0, step: 1 },
];

const HORIZ: ParamRowField[] = [
  { param: "PSC_NE_POS_P", label: "Position XY P", step: 0.05 },
  { param: "PSC_NE_VEL_P", label: "Velocity XY P", step: 0.1 },
  { param: "PSC_NE_VEL_I", label: "Velocity XY I", step: 0.01 },
  { param: "PSC_NE_VEL_D", label: "Velocity XY D", step: 0.01 },
];

// FS_PRESS_* and FS_TEMP_* watch the sealed electronics enclosure (default
// limit 105 kPa), not the water around the vehicle; they set no depth limit.
const FAILSAFE: ParamRowField[] = [
  { param: "FS_LEAK_ENABLE", label: "Leak Failsafe" },
  { param: "FS_PRESS_ENABLE", label: "Enclosure Pressure Failsafe" },
  { param: "FS_PRESS_MAX", label: "Max Enclosure Pressure (Pa)", step: 100 },
  { param: "FS_TEMP_ENABLE", label: "Enclosure Temperature Failsafe" },
  { param: "FS_TEMP_MAX", label: "Max Enclosure Temp (°C)", step: 1 },
];

// ArduSub supports 16 joystick buttons, each with a primary + shifted function.
const BUTTONS: ParamRowField[] = Array.from({ length: 16 }, (_, i) => ({
  param: `BTN${i}_FUNCTION`,
  label: `Button ${i}`,
}));
const SHIFT_BUTTONS: ParamRowField[] = Array.from({ length: 16 }, (_, i) => ({
  param: `BTN${i}_SFUNCTION`,
  label: `Button ${i} (shifted)`,
}));

const ALL_FIELDS = [...DEPTH, ...HORIZ, ...FAILSAFE, ...BUTTONS, ...SHIFT_BUTTONS];

export function SubConfigPanel() {
  const tr = useTranslations("fcPanels.subConfigPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("sub-config");
  const [showButtons, setShowButtons] = useState(false);

  const paramNames = useMemo(() => withPreviousNames(ALL_FIELDS.map((f) => f.param)), []);
  // Buttons + failsafe params can vary by build; keep them optional so a partial
  // set never errors the panel.
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, optionalParams: paramNames, panelId: "sub-config" });
  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} />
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
        <PanelHeader title={tr("subConfiguration")} subtitle={tr("depthHoldPositionControlFailsafes")}
          icon={<Waves size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        {section("Depth Hold", <Waves size={14} className="text-accent-primary" />, DEPTH)}
        {section("Horizontal Position", <Waves size={14} className="text-accent-primary" />, HORIZ)}
        {section("Failsafes", <ShieldAlert size={14} className="text-accent-primary" />, FAILSAFE)}

        <div className="border border-border-default bg-bg-secondary">
          <button onClick={() => setShowButtons((v) => !v)} className="flex items-center gap-2 w-full px-4 py-3 text-left cursor-pointer hover:bg-bg-tertiary/50">
            <Gamepad2 size={14} className="text-accent-primary" />
            <h2 className="text-sm font-medium text-text-primary">{tr("joystickButtons")}</h2>
            <span className="text-[10px] text-text-tertiary ml-auto">{showButtons ? "▾" : "▸"}</span>
          </button>
          {showButtons && (
            <div className="px-4 pb-4 space-y-6">
              <div className="space-y-3 pt-2">{BUTTONS.map(renderField)}</div>
              <div>
                <p className="text-[10px] text-text-tertiary mb-3">{tr("shiftedFunctionsHeldWhileThe")}</p>
                <div className="space-y-3">{SHIFT_BUTTONS.map(renderField)}</div>
              </div>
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
