"use client";

/**
 * @module fc/frame/ArduPilotHeliPanel
 * @description ArduPilot traditional-helicopter configuration. Covers the
 * swashplate + collective geometry (H_SW_*, H_COL_*), rotor speed control
 * (H_RSC_*: mode, ramp/run-up, idle, throttle curve, governor), and
 * autorotation (AROT_*). Shown only for an ArduPilot vehicle that reports the
 * helicopter type; enum fields are driven by the FC-served parameter metadata
 * so option labels are firmware-exact (no hardcoded guesses).
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Fan, Save, HardDrive, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { isFrameGeometryParam } from "../shared/frame-geometry-params";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { resolveParamName, withPreviousNames } from "@/lib/fc/param-renames";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext } from "../shared/ParamFieldRow";
import { FcSection } from "@/components/fc/shared/FcSection";
import { SaveBarLabel } from "@/components/fc/shared/SaveBarLabel";

const SWASH_PARAMS = [
  "H_SW_TYPE", "H_COL_MIN", "H_COL_MAX",
  "H_COL_ANG_MIN", "H_COL_ANG_MAX", "H_CYC_MAX", "H_SW_PHANG",
];
const RSC_PARAMS = [
  "H_RSC_MODE", "H_RSC_SETPOINT", "H_RSC_RAMP_TIME", "H_RSC_RUNUP_TIME",
  "H_RSC_CRITICAL", "H_RSC_IDLE", "H_RSC_SLEWRATE",
];
const THRCRV_PARAMS = ["H_RSC_THRCRV_0", "H_RSC_THRCRV_25", "H_RSC_THRCRV_50", "H_RSC_THRCRV_75", "H_RSC_THRCRV_100"];
const GOV_PARAMS = ["H_RSC_GOV_RPM", "H_RSC_GOV_DROOP", "H_RSC_GOV_RANGE", "H_RSC_GOV_COMP", "H_RSC_GOV_TORQUE"];
const AROT_PARAMS = [
  "AROT_ENABLE", "AROT_HS_SET_PT", "AROT_FWD_SP_TARG", "AROT_XY_ACC_MAX",
  "H_RSC_AROT_ENBL", "H_RSC_AROT_IDLE", "H_RSC_AROT_RAMP", "H_RSC_AROT_RUNUP",
];

const CORE_PARAMS = ["FRAME_CLASS", "H_SW_TYPE", "H_RSC_MODE"];
const OPTIONAL_PARAMS = [
  ...SWASH_PARAMS.filter((n) => n !== "H_SW_TYPE"),
  ...RSC_PARAMS.filter((n) => n !== "H_RSC_MODE"),
  ...THRCRV_PARAMS, ...GOV_PARAMS, ...AROT_PARAMS,
];
const OPTIONAL_READS = withPreviousNames(OPTIONAL_PARAMS);

export function ArduPilotHeliPanel() {
  const tm = useTranslations("fcPanels.arduPilotHeliPanel");
  const scrollRef = usePanelScroll("ap-heli");
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const metadata = useParamMetadataMap();

  const panelParams = usePanelParams({
    paramNames: CORE_PARAMS,
    optionalParams: OPTIONAL_READS,
    panelId: "ap-heli",
  });
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, missingOptional,
    refresh, setLocalValue,
  } = panelParams;
  const { saving, save: handleSave, flashing, flash: handleFlash } =
    useParamPanelActions(panelParams);

  const connected = useDroneManager(selectSelectedProtocol) !== null;
  const hasDirty = dirtyParams.size > 0;
  // A staged swashplate edit is refused while the vehicle may be armed: say
  // so on Save rather than let the whole batch fail as "some parameters failed".
  const geometryBlocked = isHardBlocked && [...dirtyParams].some(isFrameGeometryParam);
  const page: ParamRowContext = { params, dirtyParams, metadata, hasLoaded, setLocalValue };
  const field = (name: string, label: string) => (
    <ParamFieldRow key={name} param={name} label={label} page={page} locked={isHardBlocked && isFrameGeometryParam(name)} lockedReason={hardBlockMessage} />
  );

  const frameClass = params.get("FRAME_CLASS");
  const isHeliFrame = frameClass === 6 || frameClass === 13;

  const section = (title: string, names: [string, string][]) => {
    const present = names.filter(([n]) => params.has(resolveParamName(n, params).name));
    if (present.length === 0) return null;
    return (
      <FcSection title={title}>
        <div className="space-y-3">
          {present.map(([n, l]) => field(n, l))}
        </div>
      </FcSection>
    );
  };

  return (
    <ArmedWarningBanner>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-6">
          <PanelHeader
            title={tm("helicopter")}
            subtitle={tm("swashplateRotorSpeedControlAnd")}
            icon={<Fan size={16} />}
            loading={loading}
            loadProgress={loadProgress}
            hasLoaded={hasLoaded}
            missingOptional={missingOptional}
            onRead={refresh}
            connected={connected}
            error={error}
          />

          {hasLoaded && !isHeliFrame && (
            <div className="flex items-start gap-2 p-2 bg-status-warning/5 border border-status-warning/20">
              <Info size={12} className="text-status-warning shrink-0 mt-0.5" />
              <p className="text-[10px] text-text-secondary">
                This vehicle&rsquo;s frame class is not a traditional helicopter
                (expected FRAME_CLASS 6 or 13). Heli settings below may not apply.
              </p>
            </div>
          )}

          {section("Swashplate & Collective", [
            ["H_SW_TYPE", "Swashplate Type"],
            ["H_COL_MIN", "Collective Min"],
            ["H_COL_MAX", "Collective Max"],
            ["H_COL_ANG_MIN", "Collective Angle Min"],
            ["H_COL_ANG_MAX", "Collective Angle Max"],
            ["H_CYC_MAX", "Cyclic Max"],
            ["H_SW_PHANG", "Phase Angle"],
          ])}

          {section("Rotor Speed Control", [
            ["H_RSC_MODE", "RSC Mode"],
            ["H_RSC_SETPOINT", "Setpoint"],
            ["H_RSC_RAMP_TIME", "Ramp Time"],
            ["H_RSC_RUNUP_TIME", "Run-up Time"],
            ["H_RSC_CRITICAL", "Critical Speed"],
            ["H_RSC_IDLE", "Idle Output"],
            ["H_RSC_SLEWRATE", "Slew Rate"],
          ])}

          {section("Throttle Curve", [
            ["H_RSC_THRCRV_0", "0%"],
            ["H_RSC_THRCRV_25", "25%"],
            ["H_RSC_THRCRV_50", "50%"],
            ["H_RSC_THRCRV_75", "75%"],
            ["H_RSC_THRCRV_100", "100%"],
          ])}

          {section("Governor", [
            ["H_RSC_GOV_RPM", "Target RPM"],
            ["H_RSC_GOV_DROOP", "Droop"],
            ["H_RSC_GOV_RANGE", "Range"],
            ["H_RSC_GOV_COMP", "Compensation"],
            ["H_RSC_GOV_TORQUE", "Torque"],
          ])}

          {section("Autorotation", [
            ["AROT_ENABLE", "Enable"],
            ["AROT_HS_SET_PT", "Target Head Speed"],
            ["AROT_FWD_SP_TARG", "Glide Speed"],
            ["AROT_XY_ACC_MAX", "Max Horizontal Accel"],
            ["H_RSC_AROT_ENBL", "RSC Bail-out Enable"],
            ["H_RSC_AROT_IDLE", "RSC Idle in Autorotation"],
            ["H_RSC_AROT_RAMP", "RSC Bail-out Ramp"],
            ["H_RSC_AROT_RUNUP", "RSC Bail-out Run-up"],
          ])}

          <div className="flex items-center gap-3 pt-1 pb-4">
            <Button
              variant="primary"
              size="lg"
              icon={<Save size={14} />}
              disabled={!hasDirty || !connected || geometryBlocked}
              title={geometryBlocked ? hardBlockMessage : undefined}
              loading={saving}
              onClick={handleSave}
            >
              <SaveBarLabel k="saveToFc" />
            </Button>
            {hasRamWrites && (
              <Button variant="secondary" size="lg" icon={<HardDrive size={14} />} loading={flashing} onClick={handleFlash}>
                <SaveBarLabel k="writeToFlash" />
              </Button>
            )}
            {hasDirty && connected && (
              <span className="text-[10px] text-status-warning"><SaveBarLabel k="unsavedChanges" /></span>
            )}
          </div>
        </div>
      </div>
    </ArmedWarningBanner>
  );
}
