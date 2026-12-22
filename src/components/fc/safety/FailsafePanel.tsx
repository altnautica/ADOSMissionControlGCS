"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedDrone, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { useParamLabel } from "@/hooks/use-param-label";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { useParamFields } from "../shared/use-param-fields";
import { ParamEnumSelect } from "../shared/ParamEnumSelect";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ShieldAlert, Battery, Radio, Gauge, MapPin, SlidersHorizontal, Mountain } from "lucide-react";
import { FenceEnableToggle, FenceTypeBits } from "./geofence-components";
import {
  apFailsafeSet, AP_FS_OPTIONAL_PARAMS, AP_FS_PARAMS, AP_SHARED_FS_PARAMS, PX4_FS_PARAMS, RC_CHANNEL_COUNT,
} from "./failsafe-constants";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const EMPTY: string[] = [];

export function FailsafePanel() {
  const f = useTranslations("fcFailsafe");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const selectedDrone = useDroneManager(selectSelectedDrone);
  const { label: pl } = useParamLabel();
  const metadata = useParamMetadataMap();
  const scrollRef = usePanelScroll("failsafe");

  const { firmwareType } = useFirmwareCapabilities();
  const isPx4 = firmwareType === 'px4';
  const isArduPilot = !isPx4;
  const vehicle = apFailsafeSet(selectedDrone?.vehicleInfo?.vehicleClass);
  const isApPlane = isArduPilot && vehicle === "plane";
  const hasRadioGcsEkf = isArduPilot && vehicle !== "plane";

  const paramNames = useMemo(
    () => isPx4 ? PX4_FS_PARAMS : [...AP_SHARED_FS_PARAMS, ...AP_FS_PARAMS[vehicle]],
    [isPx4, vehicle],
  );
  const optionalParams = isPx4 ? EMPTY : AP_FS_OPTIONAL_PARAMS;

  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, missingOptional,
    refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, optionalParams, panelId: "failsafe" });
  const { saving, save: handleSave, flashing, flash: handleFlash } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const { number, choice, enumValues, bitmaskBits } = useParamFields({ params, hasLoaded, setLocalValue }, metadata);
  const pwm = { min: 800, max: 1200, step: 1, unit: "\u03BCs" };
  const fsOptions = params.get("FS_OPTIONS");

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={f("failsafeConfiguration")} subtitle={f("configureFailsafeActionsForLoss")}
          loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded} onRead={refresh}
          connected={connected} error={error} missingOptional={missingOptional} />

        {hasRadioGcsEkf && <FcSection icon={<Gauge size={14} />} title={f("radioFailsafe")} description={f("triggeredWhenTheRCThrottle")}>
          {choice("FS_THR_ENABLE", f("radioFailsafeAction"), { star: true })}
          {number("FS_THR_VALUE", f("throttlePWMThreshold"), { star: true, ...pwm })}
          {params.has("RC_FS_TIMEOUT") && number("RC_FS_TIMEOUT", f("rcFailsafeTimeoutS"), { star: true, min: 0.1, max: 10, step: 0.1, unit: "s" })}
          <p className="text-[10px] text-text-tertiary">{f("throttleHint")}</p>
        </FcSection>}

        {isArduPilot && vehicle === "rover" && <FcSection icon={<ShieldAlert size={14} />} title={f("roverFailsafe")} description={f("roverFailsafeDescription")}>
          {choice("FS_ACTION", f("action"), { star: true })}
          {number("FS_TIMEOUT", f("timeoutS"), { star: true, min: 1, max: 100, step: 0.5, unit: "s" })}
        </FcSection>}

        {isArduPilot && vehicle === "sub" && <FcSection icon={<Gauge size={14} />} title={f("pilotInputFailsafe")} description={f("pilotInputFailsafeDescription")}>
          {choice("FS_PILOT_INPUT", f("action"), { star: true })}
          {number("FS_PILOT_TIMEOUT", f("timeoutS"), { star: true, min: 0.1, max: 3, step: 0.1, unit: "s" })}
        </FcSection>}

        {isApPlane && <FcSection icon={<ShieldAlert size={14} />} title={f("shortFailsafe")} description={f("triggeredOnBriefSignalLoss")}>
          {choice("FS_SHORT_ACTN", f("action"), { star: true })}
          {params.has("RC_FS_TIMEOUT") && number("RC_FS_TIMEOUT", f("rcFailsafeTimeoutS"), { star: true, min: 0.1, max: 10, step: 0.1, unit: "s" })}
        </FcSection>}

        {isApPlane && <FcSection icon={<ShieldAlert size={14} />} title={f("longFailsafe")} description={f("triggeredOnExtendedSignalLoss")}>
          {choice("FS_LONG_ACTN", f("action"), { star: true })}
          {number("FS_LONG_TIMEOUT", f("timeoutS"), { star: true, min: 0, step: 0.1, unit: "s" })}
        </FcSection>}

        {isApPlane && <FcSection icon={<Gauge size={14} />} title={f("throttleFailsafe")} description={f("triggeredOnRCThrottleLoss")}>
          {choice("THR_FAILSAFE", f("throttleFailsafe"), { star: true })}
          {number("THR_FS_VALUE", f("throttlePWMValue"), pwm)}
        </FcSection>}

        {isArduPilot && <FcSection icon={<Battery size={14} />} title={f("batteryFailsafe")} description={f("triggeredOnLowBatteryVoltage")}>
          {choice("BATT_FS_VOLTSRC", f("voltageSource"), { star: true })}
          {number("BATT_LOW_VOLT", f("lowVoltageThreshold"), { star: true, min: 0, step: 0.1, unit: "V" })}
          {choice("BATT_FS_LOW_ACT", f("lowVoltageAction"), { star: true })}
        </FcSection>}

        {/* PX4 has one battery failsafe action (COM_LOW_BAT_ACT) with its own
            enum; the canonical BATT_FS_LOW_ACT name maps onto it. Its
            thresholds are remaining-charge fractions, not volts. */}
        {isPx4 && <FcSection icon={<Battery size={14} />} title={f("batteryFailsafePX4")} description={f("actionOnLowAndCritical")}>
          {number("BATT_LOW_VOLT", f("lowThreshold"), { star: true, min: 0.12, max: 0.5, step: 0.01, unit: "fraction" })}
          <p className="text-[10px] text-text-tertiary">{f("px4BattFractionHint")}</p>
          {choice("BATT_FS_LOW_ACT", f("batteryFailsafeAction"), { star: true })}
        </FcSection>}

        {hasRadioGcsEkf && <FcSection icon={<Radio size={14} />} title={f("gcsFailsafe")} description={f("triggeredOnGCSLinkLoss")}>
          {choice("FS_GCS_ENABLE", f("gcsFailsafeAction"), { star: true })}
          {number("FS_GCS_TIMEOUT", f("timeout"), { star: true, min: 2, max: 120, step: 1, unit: "s" })}
        </FcSection>}

        {isApPlane && <FcSection icon={<Radio size={14} />} title={f("gcsFailsafe")} description={f("triggeredOnGCSLinkLoss")}>
          {choice("FS_GCS_ENABL", f("gcsFailsafe"), { star: true })}
        </FcSection>}

        {hasRadioGcsEkf && <FcSection icon={<ShieldAlert size={14} />} title={f("ekfCrashFailsafe")} description={f("triggeredOnNavigationVarianceOr")}>
          {choice("FS_EKF_ACTION", f("ekfFailsafeAction"), { star: true })}
          {number("FS_EKF_THRESH", f("ekfThreshold"), { star: true, min: 0, max: 1, step: 0.05 })}
          {choice("FS_CRASH_CHECK", f("crashCheck"), { star: true })}
        </FcSection>}

        {isArduPilot && (params.has("TERRAIN_ENABLE") || params.has("FS_TERRAIN_ENAB")) && <FcSection icon={<Mountain size={14} />} title={f("terrainFailsafe")} description={f("triggeredWhenTerrainDataIs")}>
          {params.has("FS_TERRAIN_ENAB") && choice("FS_TERRAIN_ENAB", f("action"), { star: true })}
          {params.has("TERRAIN_ENABLE") && choice("TERRAIN_ENABLE", f("terrainFollowing"), { star: true })}
        </FcSection>}

        {fsOptions !== undefined && <FcSection icon={<ShieldAlert size={14} />} title={f("failsafeOptions")} description={f("fsOPTIONSBitmaskAdditionalFailsafe")}>
          <div className="space-y-1.5">
            {[...bitmaskBits("FS_OPTIONS")].map(([bit, text]) => (
              <label key={bit} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={(fsOptions & (1 << bit)) !== 0} onChange={() => setLocalValue("FS_OPTIONS", fsOptions ^ (1 << bit))} className="accent-accent-primary" />
                <span className="text-xs text-text-secondary">{text}</span>
              </label>
            ))}
          </div>
          <p className="text-[10px] font-mono text-text-tertiary mt-2">FS_OPTIONS = {fsOptions} (0x{fsOptions.toString(16).padStart(4, "0")})</p>
        </FcSection>}

        {isArduPilot && <FcSection icon={<SlidersHorizontal size={14} />} title={f("rcChannelOptions")} description={f("perChannelRCSwitchFunctions")}>
          <div className="space-y-2">
            {Array.from({ length: RC_CHANNEL_COUNT }, (_, i) => {
              const ch = i + 1;
              const paramName = `RC${ch}_OPTION`;
              return (
                <div key={ch} className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-text-secondary w-6 text-right">CH{ch}</span>
                  <div className="flex-1 min-w-0">
                    <ParamEnumSelect values={enumValues(paramName)} value={params.get(paramName)} loaded={hasLoaded} onChange={(v) => setLocalValue(paramName, v)} />
                  </div>
                </div>
              );
            })}
          </div>
        </FcSection>}

        {/* FENCE_ENABLE is a 0/1 switch and the fence types are the FENCE_TYPE
            bitmask. PX4's breach action enum is on the Geofence page. */}
        {isArduPilot && <FcSection icon={<MapPin size={14} />} title={f("geofence")} description={f("geographicalBoundaryEnforcement")}>
          <FenceEnableToggle label={pl("FENCE_ENABLE")} value={params.get("FENCE_ENABLE")} loaded={hasLoaded} onChange={(v) => setLocalValue("FENCE_ENABLE", v)} />
          <FenceTypeBits bits={bitmaskBits("FENCE_TYPE")} value={params.get("FENCE_TYPE")} loaded={hasLoaded} onChange={(v) => setLocalValue("FENCE_TYPE", v)} />
          {choice("FENCE_ACTION", f("breachAction"), { star: true })}
          {number("FENCE_RADIUS", f("maxRadius"), { min: 0, step: 1, unit: "m" })}
          {vehicle !== "rover" && number("FENCE_ALT_MAX", f("maxAltitude"), { min: 0, step: 1, unit: "m" })}
          {vehicle !== "rover" && number("FENCE_ALT_MIN", f("minAltitude"), { min: -100, step: 0.5, unit: "m" })}
        </FcSection>}

        {isPx4 && hasLoaded && (
          <section className="border-t border-border-strong pt-4 mt-4">
            <h3 className="text-sm font-medium text-text-secondary mb-3 flex items-center gap-2"><Gauge size={14} /> {f("ekfPosTitle")}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {number("COM_POS_FS_EPH", f("maxEph"), { min: -1, max: 400, step: 0.5 })}
              {number("COM_VEL_FS_EVH", f("maxEvh"), { min: 0, max: 10, step: 0.5 })}
            </div>
          </section>
        )}

        <PanelSaveBar
          onSave={handleSave}
          saving={saving}
          saveDisabled={!hasDirty || !connected}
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
