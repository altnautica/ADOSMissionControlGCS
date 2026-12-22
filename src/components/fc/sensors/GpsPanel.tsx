"use client";

import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useTranslations } from "next-intl";

import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ParamSelect } from "../shared/ParamEnumSelect";
import { ParamNumberField } from "../shared/ParamNumberInput";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { MapPin, Navigation, ShieldAlert, Info } from "lucide-react";
import { gpsParamNames, GPS_PROVIDER_OPTIONS, SBAS_MODE_OPTIONS, SANITY_CHECK_OPTIONS } from "./gps-constants";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const GPS_SWITCHES = [
  { param: "BF_GPS_AUTO_CONFIG", labelKey: "autoConfig" },
  { param: "BF_GPS_AUTO_BAUD", labelKey: "autoBaud" },
  { param: "BF_GPS_USE_GALILEO", labelKey: "galileoSupport" },
] as const;

export function GpsPanel() {
  const ol = useOptionLabels();
  const tk = useTranslations("fcPanels.gpsPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const scrollRef = usePanelScroll("gps");

  const panelParams = usePanelParams({ paramNames: gpsParamNames, panelId: "gps" });
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded,
    refresh, setLocalValue,
  } = panelParams;
  const { saving, flashing, save: handleSave, flash: handleFlash } = useParamPanelActions(panelParams);

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;


  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader
          title="GPS"
          subtitle={tk("gpsProtocolAndGPSRescue")}
          icon={<MapPin size={16} />}
          loading={loading}
          loadProgress={loadProgress}
          hasLoaded={hasLoaded}
          onRead={refresh}
          connected={connected}
          error={error}
        />

        {/* GPS Protocol */}
        <FcSection icon={<Navigation size={14} />} title={tk("gpsProtocol")}>
          <ParamSelect
            label={tk("provider")}
            options={GPS_PROVIDER_OPTIONS}
            value={params.get("BF_GPS_PROVIDER")} loaded={hasLoaded}
            onChange={(v) => setLocalValue("BF_GPS_PROVIDER", v)}
          />
          <ParamSelect
            label={tk("sbasMode")}
            options={ol(SBAS_MODE_OPTIONS)}
            value={params.get("BF_GPS_SBAS_MODE")} loaded={hasLoaded}
            onChange={(v) => setLocalValue("BF_GPS_SBAS_MODE", v)}
          />
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-2">
            {GPS_SWITCHES.map(({ param, labelKey }) => {
              const value = params.get(param);
              return (
                <label key={param} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={value === 1}
                    disabled={value === undefined}
                    onChange={() => setLocalValue(param, value === 1 ? 0 : 1)}
                    className="accent-accent-primary"
                  />
                  <span className="text-xs text-text-secondary">{tk(labelKey)}</span>
                </label>
              );
            })}
          </div>
        </FcSection>

        {/* GPS Rescue */}
        <FcSection icon={<ShieldAlert size={14} />} title={tk("gpsRescue")} actions={<span className="text-[10px] text-text-tertiary ml-auto">{tk("betaflightReturnToHome")}</span>}>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ParamNumberField
              label={tk("maxRescueAngle")}
              step="1"
              min="0"
              max="60"
              unit="deg"
              value={params.get("BF_GPS_RESCUE_ANGLE")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_ANGLE", v)}
            />
            <ParamNumberField
              label={tk("initialAltitude")}
              step="1"
              min="1"
              max="200"
              unit="m"
              value={params.get("BF_GPS_RESCUE_INITIAL_ALT")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_INITIAL_ALT", v)}
            />
            <ParamNumberField
              label={tk("descentDistance")}
              step="10"
              min="0"
              max="500"
              unit="m"
              value={params.get("BF_GPS_RESCUE_DESCENT_DIST")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_DESCENT_DIST", v)}
            />
            <ParamNumberField
              label={tk("groundSpeed")}
              step="50"
              min="0"
              max="3000"
              unit="cm/s"
              value={params.get("BF_GPS_RESCUE_GROUND_SPEED")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_GROUND_SPEED", v)}
            />
            <ParamNumberField
              label={tk("throttleMin")}
              step="10"
              min="1000"
              max="2000"
              value={params.get("BF_GPS_RESCUE_THROTTLE_MIN")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_THROTTLE_MIN", v)}
            />
            <ParamNumberField
              label={tk("throttleMax")}
              step="10"
              min="1000"
              max="2000"
              value={params.get("BF_GPS_RESCUE_THROTTLE_MAX")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_THROTTLE_MAX", v)}
            />
            <ParamNumberField
              label={tk("throttleHover")}
              step="10"
              min="1000"
              max="2000"
              value={params.get("BF_GPS_RESCUE_THROTTLE_HOVER")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("BF_GPS_RESCUE_THROTTLE_HOVER", v)}
            />
            <ParamSelect
              label={tk("sanityChecks")}
              options={ol(SANITY_CHECK_OPTIONS)}
              value={params.get("BF_GPS_RESCUE_SANITY_CHECKS")} loaded={hasLoaded}
              onChange={(v) => setLocalValue("BF_GPS_RESCUE_SANITY_CHECKS", v)}
            />
          </div>
          <ParamNumberField
            label={tk("minSatellites")}
            step="1"
            min="0"
            max="20"
            value={params.get("BF_GPS_RESCUE_MIN_SATS")} loaded={hasLoaded}
            onStage={(v) => setLocalValue("BF_GPS_RESCUE_MIN_SATS", v)}
          />

          {/* Info note */}
          <div className="flex items-start gap-2 mt-2 p-2 bg-accent-primary/5 border border-accent-primary/20">
            <Info size={12} className="text-accent-primary shrink-0 mt-0.5" />
            <p className="text-[10px] text-text-secondary">
              {tk("gpsRescueMustAlsoBe")}
            </p>
          </div>
        </FcSection>

        {/* Save */}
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
