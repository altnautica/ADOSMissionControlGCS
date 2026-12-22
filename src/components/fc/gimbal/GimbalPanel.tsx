"use client";

import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useParamLabel } from "@/hooks/use-param-label";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useToast } from "@/components/ui/toast";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { PanelHeader } from "../shared/PanelHeader";
import { ParamSelect } from "../shared/ParamEnumSelect";
import { ParamNumberField } from "../shared/ParamNumberInput";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Move3D, Crosshair, RotateCcw, MapPin, Settings2 } from "lucide-react";
import { ParamFieldLabel } from "../parameters/ParamFieldLabel";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { withCurrent } from "../frame/enum-options";
import {
  AP_GIMBAL_PARAMS, PX4_GIMBAL_PARAMS, PX4_MAN_INPUT_OPTIONS,
  MNT_TYPE_OPTIONS, PX4_MNT_MODE_IN_OPTIONS, MNT_MODE_OPTIONS,
  LiveStat,
} from "./gimbal-constants";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const AXIS_LIMITS = [
  { axis: "Pitch", min: "MNT1_PITCH_MIN", max: "MNT1_PITCH_MAX" },
  { axis: "Roll", min: "MNT1_ROLL_MIN", max: "MNT1_ROLL_MAX" },
  { axis: "Yaw", min: "MNT1_YAW_MIN", max: "MNT1_YAW_MAX" },
] as const;

const RC_INPUTS = [
  { param: "MNT1_RC_IN_TILT", labelKey: "rcTilt" },
  { param: "MNT1_RC_IN_ROLL", labelKey: "rcRoll" },
  { param: "MNT1_RC_IN_PAN", labelKey: "rcPan" },
] as const;

export function GimbalPanel() {
  const ol = useOptionLabels();
  const protocol = useDroneManager(selectSelectedProtocol);
  const { toast } = useToast();
  const t = useTranslations("fcToasts.gimbal");
  const g = useTranslations("fcGimbal");
  const { firmwareType } = useFirmwareCapabilities();
  const isPx4 = firmwareType === "px4";
  const gimbalParams = isPx4 ? PX4_GIMBAL_PARAMS : AP_GIMBAL_PARAMS;
  const { label: pl } = useParamLabel();
  const metadata = useParamMetadataMap();
  const lbl = (raw: string) => <ParamFieldLabel raw={pl(raw)} metadata={metadata} />;
  const [manualPitch, setManualPitch] = useState(0);
  const [manualYaw, setManualYaw] = useState(0);
  const [roiLat, setRoiLat] = useState("");
  const [roiLon, setRoiLon] = useState("");
  const [roiAlt, setRoiAlt] = useState("0");
  const [roiSending, setRoiSending] = useState(false);
  const [liveMode, setLiveMode] = useState("2");
  const [modeSending, setModeSending] = useState(false);

  // Hidden once the gimbal attitude stops arriving, never frozen on screen.
  const latestGimbal = useFreshTelemetry("gimbal");

  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded,
    refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames: gimbalParams, optionalParams: gimbalParams, panelId: "gimbal" });
  const { saving, save: handleSave, flashing, flash: handleFlash } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = protocol !== null;
  const hasDirty = dirtyParams.size > 0;
  // ArduPilot MNT1_TYPE 0 is "None"; PX4's MNT_MODE_IN (mapped from MNT1_TYPE)
  // disables the mount with -1 and uses 0 for Auto.
  const mountType = params.get("MNT1_TYPE");
  const mountEnabled = mountType !== undefined && mountType !== (isPx4 ? -1 : 0);
  const hasRcInputs = RC_INPUTS.some(({ param }) => params.has(param));


  // Manual aim range: the mount's configured limits when reported, else the
  // full mechanical range the command accepts.
  const pitchMin = params.get("MNT1_PITCH_MIN") ?? -90;
  const pitchMax = params.get("MNT1_PITCH_MAX") ?? 90;
  const yawMin = params.get("MNT1_YAW_MIN") ?? -180;
  const yawMax = params.get("MNT1_YAW_MAX") ?? 180;

  const sendAngle = useCallback(async (pitch: number, yaw: number) => {
    if (!protocol) return;
    const result = await protocol.setGimbalAngle(pitch, 0, yaw);
    if (!result.success) toast(result.message || t("angleRefused"), "error");
  }, [protocol, toast, t]);

  const handleCenter = useCallback(() => {
    setManualPitch(0);
    setManualYaw(0);
    void sendAngle(0, 0);
  }, [sendAngle]);

  async function handleSetMountMode() {
    if (!protocol?.facets.camera) return;
    setModeSending(true);
    const result = await protocol.facets.camera.setGimbalMode(Number(liveMode));
    setModeSending(false);
    if (result.success) toast(t("mountModeSet"), "success");
    else toast(result.message || t("mountModeFailed"), "error");
  }

  async function handleSetROI() {
    if (!protocol?.facets.camera) return;
    const lat = parseFloat(roiLat);
    const lon = parseFloat(roiLon);
    const alt = parseFloat(roiAlt) || 0;
    if (isNaN(lat) || isNaN(lon)) { toast(t("invalidLatLon"), "warning"); return; }
    setRoiSending(true);
    const result = await protocol.facets.camera.setGimbalROI(lat, lon, alt);
    setRoiSending(false);
    if (result.success) toast(t("roiSet"), "success");
    else toast(result.message || t("roiFailed"), "error");
  }

  return (
    <ArmedWarningBanner>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-6">
          <PanelHeader title={g("title")} subtitle={g("subtitle")} icon={<Move3D size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded} onRead={refresh} connected={connected} error={error} />

          {isPx4 && <p className="text-xs text-text-tertiary mb-3">{g("px4Note")}</p>}

          {params.has("MNT1_TYPE") && (
            <FcSection icon={<Move3D size={14} />} title={g("configTitle")} description={g("configDesc")}>
              <ParamSelect
                label={lbl(`MNT1_TYPE — ${isPx4 ? g("inputMode") : g("mountType")}`)}
                options={withCurrent(isPx4 ? PX4_MNT_MODE_IN_OPTIONS : ol(MNT_TYPE_OPTIONS), mountType)}
                value={params.get("MNT1_TYPE")} loaded={hasLoaded}
                onChange={(v) => setLocalValue("MNT1_TYPE", v)}
              />
              {mountEnabled && params.has("MNT1_DEFLT_MODE") && (
                <ParamSelect label={lbl(`MNT1_DEFLT_MODE — ${g("defaultMode")}`)} options={withCurrent(ol(MNT_MODE_OPTIONS), params.get("MNT1_DEFLT_MODE"))} value={params.get("MNT1_DEFLT_MODE")} loaded={hasLoaded} onChange={(v) => setLocalValue("MNT1_DEFLT_MODE", v)} />
              )}
            </FcSection>
          )}

          {mountEnabled && AXIS_LIMITS.some(({ min, max }) => params.has(min) || params.has(max)) && (
            <FcSection icon={<Move3D size={14} />} title={g("axisTitle")} description={g("axisDesc")}>
              <div className="space-y-4">
                {AXIS_LIMITS.filter(({ min, max }) => params.has(min) || params.has(max)).map(({ axis, min, max }) => (
                  <div key={axis}>
                    <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">{g(`axis.${axis}`)}</span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                      {params.has(min) && <ParamNumberField label={g("min")} step="1" unit="°" value={params.get(min)} loaded={hasLoaded} onStage={(v) => setLocalValue(min, v)} />}
                      {params.has(max) && <ParamNumberField label={g("max")} step="1" unit="°" value={params.get(max)} loaded={hasLoaded} onStage={(v) => setLocalValue(max, v)} />}
                    </div>
                  </div>
                ))}
                {params.has("MNT1_RC_RATE") && (
                  <ParamNumberField label={lbl(`MNT1_RC_RATE — ${g("rcRate")}`)} step="1" min="0" unit="deg/s" value={params.get("MNT1_RC_RATE")} loaded={hasLoaded} onStage={(v) => setLocalValue("MNT1_RC_RATE", v)} />
                )}
              </div>
            </FcSection>
          )}

          {mountEnabled && (hasRcInputs || !isPx4) && (
            <FcSection icon={<Move3D size={14} />} title={g("rcTitle")} description={g("rcDesc")}>
              <div className="space-y-3">
                {RC_INPUTS.filter(({ param }) => params.has(param)).map(({ param, labelKey }) => (
                  <ParamSelect key={param} label={lbl(`${param} — ${g(labelKey)}`)} options={withCurrent(PX4_MAN_INPUT_OPTIONS, params.get(param))} value={params.get(param)} loaded={hasLoaded} onChange={(v) => setLocalValue(param, v)} />
                ))}
                {!isPx4 && !hasRcInputs && (
                  <p className="text-[10px] text-text-tertiary">{g("rcAssignHint")}</p>
                )}
              </div>
            </FcSection>
          )}

          {mountEnabled && latestGimbal && (
            <FcSection icon={<Crosshair size={14} />} title={g("liveTitle")} description={g("liveDesc")}>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                <LiveStat label={g("axis.Pitch")} value={latestGimbal.pitch.toFixed(1)} unit="°" />
                <LiveStat label={g("axis.Roll")} value={latestGimbal.roll.toFixed(1)} unit="°" />
                <LiveStat label={g("axis.Yaw")} value={latestGimbal.yaw.toFixed(1)} unit="°" />
              </div>
            </FcSection>
          )}

          {mountEnabled && connected && (
            <FcSection icon={<Settings2 size={14} />} title={g("mountModeTitle")} description={g("mountModeDesc")}>
              <div className="flex items-end gap-3">
                <div className="flex-1"><Select label={g("activeMode")} options={[...ol(MNT_MODE_OPTIONS)]} value={liveMode} onChange={setLiveMode} /></div>
                <Button size="sm" onClick={handleSetMountMode} loading={modeSending}><Settings2 size={12} className="mr-1" /> {g("setMode")}</Button>
              </div>
            </FcSection>
          )}

          {mountEnabled && connected && (
            <FcSection icon={<Move3D size={14} />} title={g("manualTitle")} description={g("manualDesc")}>
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1"><span className="text-xs text-text-secondary">{g("axis.Pitch")}</span><span className="text-xs font-mono text-text-tertiary">{manualPitch}°</span></div>
                  <input type="range" aria-label={g("pitchAria")} min={pitchMin} max={pitchMax} value={manualPitch} onChange={(e) => setManualPitch(Number(e.target.value))} onPointerUp={() => void sendAngle(manualPitch, manualYaw)} onKeyUp={() => void sendAngle(manualPitch, manualYaw)} className="w-full h-1.5 bg-bg-tertiary rounded-full appearance-none cursor-pointer accent-accent-primary" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1"><span className="text-xs text-text-secondary">{g("axis.Yaw")}</span><span className="text-xs font-mono text-text-tertiary">{manualYaw}°</span></div>
                  <input type="range" aria-label={g("yawAria")} min={yawMin} max={yawMax} value={manualYaw} onChange={(e) => setManualYaw(Number(e.target.value))} onPointerUp={() => void sendAngle(manualPitch, manualYaw)} onKeyUp={() => void sendAngle(manualPitch, manualYaw)} className="w-full h-1.5 bg-bg-tertiary rounded-full appearance-none cursor-pointer accent-accent-primary" />
                </div>
                <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={handleCenter}><RotateCcw size={12} className="mr-1" /> {g("center")}</Button></div>
              </div>
            </FcSection>
          )}

          {mountEnabled && connected && (
            <FcSection icon={<MapPin size={14} />} title={g("roiTitle")} description={g("roiDesc")}>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                <Input label={g("latitude")} type="number" step="0.000001" value={roiLat} onChange={(e) => setRoiLat(e.target.value)} placeholder="-33.8688" />
                <Input label={g("longitude")} type="number" step="0.000001" value={roiLon} onChange={(e) => setRoiLon(e.target.value)} placeholder="151.2093" />
                <Input label={g("altitude")} type="number" step="1" unit="m" value={roiAlt} onChange={(e) => setRoiAlt(e.target.value)} />
              </div>
              <Button size="sm" onClick={handleSetROI} loading={roiSending}><MapPin size={12} className="mr-1" /> {g("setRoi")}</Button>
            </FcSection>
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
