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
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useParamEnums } from "../shared/ParamEnumSelect";
import { GnssConstellationEditor } from "./GnssConstellationEditor";
import { MapPin, Navigation, Satellite, Compass, Info } from "lucide-react";
import {
  apGpsParamNames,
  apGpsOptionalParamNames,
  AP_GPS_TYPE_OPTIONS,
  AP_GPS_AUTO_SWITCH_OPTIONS,
  AP_GPS_PRIMARY_OPTIONS,
  AP_GPS_RATE_OPTIONS,
  AP_GPS_SBAS_OPTIONS,
  AP_GPS_AUTO_CONFIG_OPTIONS,
  AP_GPS_NAVFILTER_OPTIONS,
  AP_GPS_MB_TYPE_OPTIONS,
  resolveApGpsName,
} from "./ap-gps-constants";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

/**
 * ArduPilot GPS configuration panel.
 *
 * Covers the AP_GPS driver surface that has no dedicated GCS control today:
 * receiver type (single + second GPS), auto-switch/blending, GNSS constellation
 * mask, update rate, SBAS, minimum elevation, automatic configuration, GPS-for-yaw
 * moving baseline, and antenna position offsets. The Betaflight GPS panel (GPS
 * Rescue) is a separate component routed for Betaflight connections.
 */
export function ArduPilotGpsPanel() {
  const ol = useOptionLabels();
  const tk = useTranslations("fcPanels.arduPilotGpsPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const scrollRef = usePanelScroll("ap-gps");
  const { bitmaskBits } = useParamEnums(useParamMetadataMap());

  const panelParams = usePanelParams({
    paramNames: apGpsParamNames,
    optionalParams: apGpsOptionalParamNames,
    panelId: "ap-gps",
  });
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, missingOptional,
    refresh, setLocalValue,
  } = panelParams;
  const { saving, flashing, save: handleSave, flash: handleFlash } = useParamPanelActions(panelParams);

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const has = (name: string) => params.has(name);
  const p = (name: string, fallback = "0") => String(params.get(name) ?? fallback);
  // Per-receiver params carry a different name before and after ArduPilot
  // 4.6; each resolves to the spelling this vehicle reported, or null.
  const type1 = resolveApGpsName("type1", params);
  const type2 = resolveApGpsName("type2", params);
  const rateMs = resolveApGpsName("rateMs", params);
  const gnssMode = resolveApGpsName("gnssMode", params);
  const mbType = resolveApGpsName("mbType", params);
  const posNames = [
    resolveApGpsName("posX", params),
    resolveApGpsName("posY", params),
    resolveApGpsName("posZ", params),
  ];
  const notOnFirmware = (what: string) => (
    <p className="text-xs text-text-tertiary">{what} is not on this firmware.</p>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader
          title="GPS"
          subtitle={tk("gpsReceiverTypeGNSSConstellations")}
          icon={<MapPin size={16} />}
          loading={loading}
          loadProgress={loadProgress}
          hasLoaded={hasLoaded}
          missingOptional={missingOptional}
          onRead={refresh}
          connected={connected}
          error={error}
        />

        {/* Receivers */}
        <FcSection icon={<Satellite size={14} />} title={tk("receivers")}>
          {type1 ? (
            <ParamSelect
              label={tk("gps1Type")}
              searchable
              options={ol(AP_GPS_TYPE_OPTIONS)}
              value={params.get(type1)} loaded={hasLoaded}
              onChange={(v) => setLocalValue(type1, v)}
            />
          ) : hasLoaded && notOnFirmware("GPS 1 type")}
          {type2 && (
            <ParamSelect
              label={tk("gps2Type")}
              searchable
              options={ol(AP_GPS_TYPE_OPTIONS)}
              value={params.get(type2)} loaded={hasLoaded}
              onChange={(v) => setLocalValue(type2, v)}
            />
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ParamSelect
              label={tk("autoSwitch")}
              options={ol(AP_GPS_AUTO_SWITCH_OPTIONS)}
              value={params.get("GPS_AUTO_SWITCH")} loaded={hasLoaded}
              onChange={(v) => setLocalValue("GPS_AUTO_SWITCH", v)}
            />
            {has("GPS_PRIMARY") && (
              <ParamSelect
                label={tk("primaryGPS")}
                options={ol(AP_GPS_PRIMARY_OPTIONS)}
                value={params.get("GPS_PRIMARY")} loaded={hasLoaded}
                onChange={(v) => setLocalValue("GPS_PRIMARY", v)}
              />
            )}
          </div>
          {has("GPS_BLEND_MASK") && (
            <ParamNumberField
              label={tk("blendMask")}
              step="1"
              min="0"
              max="7"
              value={params.get("GPS_BLEND_MASK")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("GPS_BLEND_MASK", v)}
            />
          )}
          <p className="text-[10px] text-text-tertiary">
            Blend Mask bits (used when Auto Switch = Blend): 1 = horizontal position, 2 = vertical position, 4 = speed.
          </p>
        </FcSection>

        {/* Constellations & rate */}
        <FcSection icon={<Navigation size={14} />} title={tk("constellationsRate")}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rateMs ? (
              <ParamSelect
                label={tk("updateRate")}
                options={ol(AP_GPS_RATE_OPTIONS)}
                value={params.get(rateMs)} loaded={hasLoaded}
                onChange={(v) => setLocalValue(rateMs, v)}
              />
            ) : hasLoaded && notOnFirmware("GPS update rate")}
            <ParamSelect
              label={tk("sbasMode")}
              options={ol(AP_GPS_SBAS_OPTIONS)}
              value={params.get("GPS_SBAS_MODE")} loaded={hasLoaded}
              onChange={(v) => setLocalValue("GPS_SBAS_MODE", v)}
            />
            <ParamSelect
              label={tk("autoConfig")}
              options={ol(AP_GPS_AUTO_CONFIG_OPTIONS)}
              value={params.get("GPS_AUTO_CONFIG")} loaded={hasLoaded}
              onChange={(v) => setLocalValue("GPS_AUTO_CONFIG", v)}
            />
            {has("GPS_NAVFILTER") && (
              <ParamSelect
                label={tk("navFilter")}
                options={ol(AP_GPS_NAVFILTER_OPTIONS)}
                value={params.get("GPS_NAVFILTER")} loaded={hasLoaded}
                onChange={(v) => setLocalValue("GPS_NAVFILTER", v)}
              />
            )}
            <ParamNumberField
              label={tk("minElevation")}
              step="1"
              min="-100"
              max="90"
              unit="deg"
              value={params.get("GPS_MIN_ELEV")} loaded={hasLoaded}
              onStage={(v) => setLocalValue("GPS_MIN_ELEV", v)}
            />
          </div>
          {gnssMode ? (
            <div className="space-y-1">
              <span className="text-xs text-text-secondary">{tk("gnssConstellations")}</span>
              <GnssConstellationEditor
                paramName={gnssMode}
                value={Number(p(gnssMode))}
                bits={bitmaskBits(gnssMode)}
                onChange={(v) => setLocalValue(gnssMode, v)}
              />
            </div>
          ) : hasLoaded && notOnFirmware("GNSS constellation mask")}
        </FcSection>

        {/* GPS for yaw + antenna offsets */}
        {(mbType || posNames.some(Boolean) || has("GPS_DRV_OPTIONS")) && (
          <FcSection icon={<Compass size={14} />} title={tk("gpsForYawAntennaOffsets")}>
            {mbType && (
              <ParamSelect
                label={tk("movingBaselineType")}
                options={ol(AP_GPS_MB_TYPE_OPTIONS)}
                value={params.get(mbType)} loaded={hasLoaded}
                onChange={(v) => setLocalValue(mbType, v)}
              />
            )}
            {posNames.some(Boolean) && (
              <div className="grid grid-cols-3 gap-3">
                {posNames.map((name, i) => {
                  const axis = ["X", "Y", "Z"][i];
                  return name ? (
                    <ParamNumberField key={axis} label={`Antenna ${axis}`} step="0.01" min="-5" max="5" unit="m" value={params.get(name)} loaded={hasLoaded} onStage={(v) => setLocalValue(name, v)} />
                  ) : (
                    <div key={axis} />
                  );
                })}
              </div>
            )}
            {has("GPS_DRV_OPTIONS") && (
              <ParamNumberField
                label={tk("driverOptions")}
                step="1"
                min="0"
                value={params.get("GPS_DRV_OPTIONS")} loaded={hasLoaded}
                onStage={(v) => setLocalValue("GPS_DRV_OPTIONS", v)}
              />
            )}
            <div className="flex items-start gap-2 mt-1 p-2 bg-accent-primary/5 border border-accent-primary/20">
              <Info size={12} className="text-accent-primary shrink-0 mt-0.5" />
              <p className="text-[10px] text-text-secondary">
                {tk("gpsForYawNeedsA")}
              </p>
            </div>
          </FcSection>
        )}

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
