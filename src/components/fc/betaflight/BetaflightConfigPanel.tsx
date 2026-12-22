"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { PanelHeader } from "../shared/PanelHeader";
import { ParamNumberField } from "../shared/ParamNumberInput";
import { Button } from "@/components/ui/button";
import {
  Settings,
  Save,
  HardDrive,
  ToggleRight,
  Shield,
  Bell,
} from "lucide-react";
import { bfConfigParamNames, featureDefsForApi, BEEPER_DEFS } from "./bf-config-constants";
import { FcSection } from "@/components/fc/shared/FcSection";
import { SaveBarLabel } from "@/components/fc/shared/SaveBarLabel";

export function BetaflightConfigPanel() {
  const tr = useTranslations("fcPanels.betaflightConfigPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const t = useTranslations("fcToasts.betaflight");
  const scrollRef = usePanelScroll("bf-config");

  const {
    params,
    loading,
    error,
    dirtyParams,
    hasRamWrites,
    loadProgress,
    hasLoaded,
    refresh,
    setLocalValue,
    saveAllToRam,
    lastSaveError,
    commitToFlash,
    revertAll,
  } = usePanelParams({
    paramNames: bfConfigParamNames,
    panelId: "bf-config",
  });
  const { saving, save: handleSave, flashing, flash: handleFlash } = useParamPanelActions(
    { saveAllToRam, lastSaveError, commitToFlash, revertAll },
    { flashSuccessMessage: t("writtenToFlash") },
  );

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;
  const mspApi = selectedProtocol?.getVehicleInfo()?.mspApiVersion;
  const featureDefs = useMemo(() => featureDefsForApi(mspApi), [mspApi]);

  // ── Feature mask helpers ───────────────────────────────────

  // A mask that was not read has no bits to flip: writing one bit over an
  // assumed 0 would clear every other one on the flight controller.
  const featureMask = params.get("BF_FEATURE_MASK");
  // Inverted: a set bit means the beeper is disabled.
  const beeperMask = params.get("BF_BEEPER_DISABLED_MASK");
  const toggleBit = (name: string, mask: number | undefined, bit: number) => {
    if (mask !== undefined) setLocalValue(name, (mask ^ (1 << bit)) >>> 0);
  };

  // Count enabled features and beepers
  const enabledFeatureCount = useMemo(
    () => featureMask === undefined ? 0 : featureDefs.filter((f) => (featureMask & (1 << f.bit)) !== 0).length,
    [featureDefs, featureMask]
  );
  const enabledBeeperCount = useMemo(
    () => beeperMask === undefined ? 0 : BEEPER_DEFS.filter((b) => (beeperMask & (1 << b.bit)) === 0).length,
    [beeperMask]
  );


  return (
    <ArmedWarningBanner>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-6">
          <PanelHeader
            title={tr("configuration")}
            subtitle={tr("featureTogglesArmingSettingsAnd")}
            icon={<Settings size={16} />}
            loading={loading}
            loadProgress={loadProgress}
            hasLoaded={hasLoaded}
            onRead={refresh}
            connected={connected}
            error={error}
          />

          {/* Feature Toggles */}
          <FcSection
            icon={<ToggleRight size={14} />}
            title={`Feature Toggles (${enabledFeatureCount}/${featureDefs.length} enabled)`}
            description={tr("enableOrDisableFirmwareFeatures")}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {featureDefs.map((feat) => {
                const checked = featureMask !== undefined && (featureMask & (1 << feat.bit)) !== 0;
                return (
                  <label
                    key={feat.bit}
                    className="flex items-start gap-2 cursor-pointer group p-1.5 rounded hover:bg-bg-tertiary/50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={featureMask === undefined}
                      onChange={() => toggleBit("BF_FEATURE_MASK", featureMask, feat.bit)}
                      className="w-3.5 h-3.5 mt-0.5 rounded border-border-default bg-bg-tertiary accent-accent-primary"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-mono text-text-primary group-hover:text-accent-primary transition-colors">
                        {feat.label}
                      </span>
                      <p className="text-[10px] text-text-tertiary leading-tight">
                        {feat.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
            <div className="mt-2 text-[10px] text-text-tertiary font-mono">
              {featureMask === undefined ? "—" : `Mask: ${featureMask} (0x${featureMask.toString(16).toUpperCase().padStart(8, "0")})`}
            </div>
          </FcSection>

          {/* Arming Configuration */}
          <FcSection
            icon={<Shield size={14} />}
            title={tr("arming")}
            description={tr("autoDisarmTimeoutAndSmall")}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <ParamNumberField
                label={tr("autoDisarmDelay")}
                step="1"
                min="0"
                max="60"
                unit="s"
                value={params.get("BF_AUTO_DISARM_DELAY")} loaded={hasLoaded}
                onStage={(v) => setLocalValue("BF_AUTO_DISARM_DELAY", v)}
              />
              <ParamNumberField
                label={tr("smallAngleLimit")}
                step="1"
                min="0"
                max="180"
                unit="deg"
                value={params.get("BF_SMALL_ANGLE")} loaded={hasLoaded}
                onStage={(v) => setLocalValue("BF_SMALL_ANGLE", v)}
              />
            </div>
            <p className="text-[10px] text-text-tertiary mt-2">
              Auto-disarm: seconds of inactivity before motors auto-disarm (0 = disabled).
              Small angle: maximum tilt angle in degrees that allows arming.
            </p>
          </FcSection>

          {/* Beeper Configuration */}
          <FcSection
            icon={<Bell size={14} />}
            title={`Beeper Configuration (${enabledBeeperCount}/${BEEPER_DEFS.length} enabled)`}
            description={tr("toggleIndividualBeeperConditionsBF")}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
              {BEEPER_DEFS.map((beep) => {
                // Inverted: bit=1 in mask means DISABLED, so checkbox enabled = bit NOT set
                const isEnabled = beeperMask !== undefined && (beeperMask & (1 << beep.bit)) === 0;
                return (
                  <label
                    key={beep.bit}
                    className="flex items-center gap-2 cursor-pointer group"
                  >
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      disabled={beeperMask === undefined}
                      onChange={() => toggleBit("BF_BEEPER_DISABLED_MASK", beeperMask, beep.bit)}
                      className="w-3.5 h-3.5 rounded border-border-default bg-bg-tertiary accent-accent-primary"
                    />
                    <span className="text-xs text-text-secondary group-hover:text-text-primary transition-colors">
                      {beep.label}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="mt-2 text-[10px] text-text-tertiary font-mono">
              {beeperMask === undefined ? "—" : `Disabled mask: ${beeperMask} (0x${beeperMask.toString(16).toUpperCase().padStart(8, "0")})`}
            </div>
          </FcSection>

          {/* Save */}
          <div className="flex items-center gap-3 pt-2 pb-4">
            <Button
              variant="primary"
              size="lg"
              icon={<Save size={14} />}
              disabled={!hasDirty || !connected}
              loading={saving}
              onClick={handleSave}
            >
              <SaveBarLabel k="saveToFc" />
            </Button>
            {hasRamWrites && (
              <Button
                variant="secondary"
                size="lg"
                icon={<HardDrive size={14} />}
                loading={flashing} onClick={handleFlash}
              >
                <SaveBarLabel k="writeToFlash" />
              </Button>
            )}
            {!connected && (
              <span className="text-[10px] text-text-tertiary">
                <SaveBarLabel k="connectToSave" />
              </span>
            )}
            {hasDirty && connected && (
              <span className="text-[10px] text-status-warning">
                <SaveBarLabel k="unsavedChanges" />
              </span>
            )}
          </div>
        </div>
      </div>
    </ArmedWarningBanner>
  );
}
