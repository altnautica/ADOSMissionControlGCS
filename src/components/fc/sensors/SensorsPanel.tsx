"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { PanelHeader } from "../shared/PanelHeader";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { Button } from "@/components/ui/button";
import { Gauge } from "lucide-react";
import { ParamEnumSelect } from "../shared/ParamEnumSelect";
import { useParamFields } from "../shared/use-param-fields";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { RangefinderFields } from "./RangefinderInstance";
import { FlowOrientYawField } from "./FlowOrientYawField";
import { validateFlowOrientYaw } from "@/lib/sensors/flow-orient-yaw";
import {
  AP_SENSOR_PARAMS, PX4_RANGEFINDER_DRIVERS, PX4_SENSOR_PARAMS, RNGFND_EXTRA_INSTANCES,
} from "./sensor-constants";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

export function SensorsPanel() {
  const tr = useTranslations("fcPanels.sensorsPanel");
  const tf = useTranslations("fcPanels.sensorsPanel.flowSetup");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const { firmwareType } = useFirmwareCapabilities();
  const isPx4 = firmwareType === "px4";
  const sensorParams = isPx4 ? PX4_SENSOR_PARAMS : AP_SENSOR_PARAMS;
  const metadata = useParamMetadataMap();
  const scrollRef = usePanelScroll("sensors");

  // Live readouts follow every sample and disappear once the link goes quiet,
  // rather than holding the last value under a "Live" label.
  const latestVfr = useFreshTelemetry("vfr");
  const latestDistance = useFreshTelemetry("distanceSensor");

  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded,
    refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames: sensorParams, optionalParams: sensorParams, panelId: "sensors" });
  const { saving, save: handleSave, flashing, flash: handleFlash } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const fields = useParamFields({ params, hasLoaded, setLocalValue }, metadata);
  const { lbl, number, choice } = fields;
  /** A driver is fitted: its other fields mean something. */
  const enabled = (typeParam: string) => (params.get(typeParam) ?? 0) !== 0;

  // A FLOW_ORIENT_YAW edit outside -17999..18000 or off the 10 cdeg step is
  // never written: a wrong flow yaw inverts the velocity feedback.
  const yawEdit = dirtyParams.has("FLOW_ORIENT_YAW") ? params.get("FLOW_ORIENT_YAW") : undefined;
  const yawBlocked = yawEdit !== undefined && !validateFlowOrientYaw(yawEdit).valid;

  // Additional ArduPilot rangefinder instances (2..A): show any that are
  // already configured (TYPE != 0), plus any the operator reveals via "Add".
  // An instance the firmware does not have is never offered.
  const [revealedRngfnd, setRevealedRngfnd] = useState<Set<string>>(new Set());
  const availableRngfnd = RNGFND_EXTRA_INSTANCES.filter((n) => params.has(`RNGFND${n}_TYPE`));
  const extraRngfnd = availableRngfnd.filter(
    (n) => enabled(`RNGFND${n}_TYPE`) || revealedRngfnd.has(n),
  );
  const canAddRngfnd = extraRngfnd.length < availableRngfnd.length;
  const addRngfnd = () => {
    const next = availableRngfnd.find((n) => !extraRngfnd.includes(n));
    if (next) setRevealedRngfnd((prev) => new Set(prev).add(next));
  };

  return (
    <ArmedWarningBanner>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-4">
          <PanelHeader
            title={tr("sensors")}
            subtitle={tr("rangefinderOpticalFlowAirspeedBarometer")}
            icon={<Gauge size={16} />}
            loading={loading}
            loadProgress={loadProgress}
            hasLoaded={hasLoaded}
            onRead={refresh}
            connected={connected}
            error={error}
          />

          {/* Rangefinder */}
          <CollapsibleSection title={tr("rangefinder")} defaultOpen>
            <div className="p-4 space-y-3">
              {isPx4 ? (
                <div className="space-y-3">
                  <h4 className="text-xs font-medium text-text-secondary">{tr("rangefinderSensors")}</h4>
                  {PX4_RANGEFINDER_DRIVERS.filter((d) => params.has(d.param)).map((d) => (
                    <ParamEnumSelect key={d.param} label={lbl(`${d.param} — ${d.label}`)} values={d.values}
                      value={params.get(d.param)} onChange={(v) => setLocalValue(d.param, v)} />
                  ))}
                  {hasLoaded && !PX4_RANGEFINDER_DRIVERS.some((d) => params.has(d.param)) && (
                    <p className="text-xs text-text-tertiary">{tr("noRangefinderDrivers")}</p>
                  )}
                  <h4 className="text-xs font-medium text-text-secondary mt-4">{tr("ekfRangeConfig")}</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {choice("EKF2_RNG_CTRL", tr("rangeAidEnable"))}
                    {number("EKF2_RNG_A_HMAX", tr("maxHeightM"), { step: 0.5, min: 1, max: 10 })}
                    {number("EKF2_RNG_NOISE", tr("noiseM"), { step: 0.01, min: 0.01 })}
                    {number("EKF2_MIN_RNG", tr("minRangeM"), { step: 0.01, min: 0.01 })}
                  </div>
                  {latestDistance && (
                    <div className="mt-2 p-3 bg-bg-tertiary/50 rounded space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-text-tertiary">{tr("liveDistance")}</span>
                        <span className="text-sm font-mono text-text-primary">
                          {(latestDistance.currentDistance / 100).toFixed(2)} <span className="text-[10px] text-text-tertiary">m</span>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <RangefinderFields instance="1" type={params.get("RNGFND1_TYPE")} fields={fields} />
                  {enabled("RNGFND1_TYPE") && (
                    <>
                      {latestDistance && (
                        <div className="mt-2 p-3 bg-bg-tertiary/50 rounded space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-text-tertiary">{tr("liveDistance")}</span>
                            <span className="text-sm font-mono text-text-primary">
                              {(latestDistance.currentDistance / 100).toFixed(2)} <span className="text-[10px] text-text-tertiary">m</span>
                            </span>
                          </div>
                          <div className="h-2 bg-bg-tertiary rounded-full overflow-hidden">
                            <div className="h-full bg-accent-primary transition-all duration-200" style={{ width: `${Math.min(100, Math.max(0, ((latestDistance.currentDistance - latestDistance.minDistance) / (latestDistance.maxDistance - latestDistance.minDistance)) * 100))}%` }} />
                          </div>
                          <div className="flex justify-between text-[9px] text-text-tertiary font-mono">
                            <span>{(latestDistance.minDistance / 100).toFixed(1)}m</span>
                            <span>{(latestDistance.maxDistance / 100).toFixed(1)}m</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  {extraRngfnd.map((n) => (
                    <div key={n} className="border-t border-border-default pt-3 mt-1 space-y-3">
                      <div className="text-xs font-medium text-text-secondary">{tr("rangefinderN", { n })}</div>
                      <RangefinderFields instance={n} type={params.get(`RNGFND${n}_TYPE`)} fields={fields} />
                    </div>
                  ))}
                  {canAddRngfnd && (
                    <Button variant="ghost" size="sm" onClick={addRngfnd} className="mt-1 self-start">
                      + Add rangefinder
                    </Button>
                  )}
                </>
              )}
            </div>
          </CollapsibleSection>

          {/* Optical flow, airspeed and barometer: PX4 sets these per driver. */}
          {!isPx4 && (<>
          <CollapsibleSection title={tr("opticalFlow")}>
            <div className="p-4 space-y-3">
              {choice("FLOW_TYPE", tr("sensorType"))}
              {enabled("FLOW_TYPE") && (
                <>
                  {number("FLOW_FXSCALER", tr("xScaler"), { step: 1, integer: true })}
                  {number("FLOW_FYSCALER", tr("yScaler"), { step: 1, integer: true })}
                  <FlowOrientYawField
                    label={lbl(`FLOW_ORIENT_YAW — ${tr("yawOrientation")}`)}
                    value={params.get("FLOW_ORIENT_YAW")}
                    onChange={(v) => setLocalValue("FLOW_ORIENT_YAW", v)}
                  />
                </>
              )}
            </div>
          </CollapsibleSection>

          {/* Airspeed */}
          <CollapsibleSection title={tr("airspeed")}>
            <div className="p-4 space-y-3">
              {choice("ARSPD_TYPE", tr("sensorType"))}
              {enabled("ARSPD_TYPE") && (
                <>
                  {choice("ARSPD_USE", tr("useAirspeed"))}
                  {number("ARSPD_OFFSET", tr("pressureOffset"), { step: 0.1, unit: "Pa" })}
                  {number("ARSPD_RATIO", tr("speedRatio"), { step: 0.01 })}
                </>
              )}
              {latestVfr && (
                <div className="mt-2 p-2 bg-bg-tertiary/50 rounded">
                  <span className="text-[10px] text-text-tertiary">{tr("liveAirspeed")}</span>
                  <span className="text-sm font-mono text-text-primary ml-2">
                    {latestVfr.airspeed !== undefined ? (
                      <>
                        {latestVfr.airspeed.toFixed(1)} <span className="text-[10px] text-text-tertiary">m/s</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </span>
                </div>
              )}
            </div>
          </CollapsibleSection>

          {/* Barometer */}
          <CollapsibleSection title={tr("barometer")}>
            <div className="p-4 space-y-3">
              {number("BARO1_GND_PRESS", tr("absolutePressure"), { step: 0.01, unit: "Pa" })}
              {number("BARO_GND_TEMP", tr("groundTemperature"), { step: 0.1, unit: "°C" })}
              {choice("BARO_PRIMARY", tr("primaryBarometer"))}
            </div>
          </CollapsibleSection>

          </>)}

          {/* Save */}
          <PanelSaveBar
            onSave={() => { if (!yawBlocked) void handleSave(); }}
            saving={saving}
            saveDisabled={!hasDirty || !connected || yawBlocked}
            saveTitle={yawBlocked ? tf("yawSaveBlocked") : undefined}
            showFlash={hasRamWrites}
            onFlash={handleFlash}
            flashing={flashing}
            hint={yawBlocked ? <span className="text-xs text-status-error">{tf("yawSaveBlocked")}</span> : undefined}
            showConnectHint={!connected}
            showUnsavedHint={hasDirty && connected}
          />
        </div>
      </div>
    </ArmedWarningBanner>
  );
}
