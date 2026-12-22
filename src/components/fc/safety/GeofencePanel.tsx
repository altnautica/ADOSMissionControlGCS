"use client";

import { useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamLabel } from "@/hooks/use-param-label";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { PanelHeader } from "../shared/PanelHeader";

import { useToast } from "@/components/ui/toast";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { checkFenceUpload, currentFenceUploadPlan } from "@/lib/planner/fence-upload-guard";
import { useGeofenceStore } from "@/stores/geofence-store";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useFenceUploadStatus } from "@/hooks/use-upload-status";
import { Shield, MapPin, ArrowUp, Circle, Download, Upload, Plus, Trash2, ToggleLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { useParamFields } from "../shared/use-param-fields";
import { FenceEnableToggle, FenceTypeBits, FENCE_TYPE_BITS, AltitudeBandViz } from "./geofence-components";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

// ── Constants ────────────────────────────────────────────────

const FENCE_PARAMS = ["FENCE_ENABLE", "FENCE_TYPE", "FENCE_RADIUS", "FENCE_MARGIN", "FENCE_ACTION", "FENCE_TOTAL"];
/** A rover has no altitude fence. */
const ALTITUDE_FENCE_PARAMS = ["FENCE_ALT_MAX", "FENCE_ALT_MIN"];
const FENCE_PARAMS_WITH_ALTITUDE = [...FENCE_PARAMS, ...ALTITUDE_FENCE_PARAMS];
/** GF_ACTION, GF_MAX_VER_DIST and GF_MAX_HOR_DIST by canonical name, then PX4's own. */
const PX4_FENCE_PARAMS = ["FENCE_ENABLE", "FENCE_ALT_MAX", "FENCE_RADIUS", "GF_SOURCE", "GF_PREDICT"];

// ── Component ────────────────────────────────────────────────

export function GeofencePanel() {
  const { firmwareType } = useFirmwareCapabilities();
  return firmwareType === "px4" ? <Px4GeofencePanel /> : <ArduPilotGeofencePanel />;
}

/**
 * PX4's fence limits. The canonical FENCE_ENABLE maps to GF_ACTION, PX4's own
 * breach-action enum (value 4 is Flight Termination, motors off), so it is an
 * action list here and never an on/off switch.
 */
function Px4GeofencePanel() {
  const t = useTranslations("geofence.panel");
  const f = useTranslations("fcFailsafe");
  const metadata = useParamMetadataMap();
  const panelParams = usePanelParams({ paramNames: PX4_FENCE_PARAMS, panelId: "geofence" });
  const { params, loading, error, dirtyParams, hasRamWrites, loadProgress, hasLoaded, refresh, setLocalValue } = panelParams;
  const connected = useDroneManager(selectSelectedProtocol) !== null;
  const { saving, flashing, save, flash } = useParamPanelActions(panelParams, {
    successMessage: t("savedToRam"),
    warningMessage: t("saveFailed"),
  });
  const { number, choice } = useParamFields({ params, hasLoaded, setLocalValue }, metadata);

  return (
    <ArmedWarningBanner>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-6">
          <PanelHeader title={t("title")} subtitle={t("subtitle")}
            icon={<Shield size={16} />} loading={loading} loadProgress={loadProgress}
            hasLoaded={hasLoaded} onRead={refresh} connected={connected} error={error} />
          <FcSection icon={<MapPin size={14} />} title={f("geofencePX4")} description={f("px4GeofenceActionAndLimits")}>
            {choice("FENCE_ENABLE", f("breachAction"), { star: true })}
            {number("FENCE_ALT_MAX", f("maxAltitude"), { min: 0, step: 1, unit: "m" })}
            {number("FENCE_RADIUS", f("maxRadius"), { min: 0, step: 1, unit: "m" })}
            {choice("GF_SOURCE", t("positionSource"))}
            {choice("GF_PREDICT", t("preemptive"))}
          </FcSection>
          <PanelSaveBar onSave={save} saving={saving} saveDisabled={dirtyParams.size === 0}
            showFlash={hasRamWrites} onFlash={flash} flashing={flashing} showUnsavedHint={dirtyParams.size > 0} />
        </div>
      </div>
    </ArmedWarningBanner>
  );
}

/** ArduPilot geofence: a 0/1 switch, the FENCE_TYPE bits and their limits. */
function ArduPilotGeofencePanel() {
  const t = useTranslations("geofence.panel");
  const tSend = useTranslations("planner.send");
  const { toast } = useToast();
  const { label: pl } = useParamLabel();
  const paramMeta = useParamMetadataMap();
  const { vehicleClass } = useFirmwareCapabilities();

  const panelParams = usePanelParams({
    paramNames: vehicleClass === "rover" ? FENCE_PARAMS : FENCE_PARAMS_WITH_ALTITUDE,
    panelId: "geofence",
  });
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue,
  } = panelParams;
  const connected = useDroneManager(selectSelectedProtocol) !== null;

  const { saving, flashing, save: handleSave, flash: handleFlash } = useParamPanelActions(panelParams, {
    successMessage: t("savedToRam"),
    warningMessage: t("saveFailed"),
  });

  const zones = useGeofenceStore((s) => s.zones);
  const addZone = useGeofenceStore((s) => s.addZone);
  const removeZone = useGeofenceStore((s) => s.removeZone);
  const toggleZoneRole = useGeofenceStore((s) => s.toggleZoneRole);
  const uploadFence = useGeofenceStore((s) => s.uploadFence);
  const downloadFence = useGeofenceStore((s) => s.downloadFence);
  const clearVehicleFence = useGeofenceStore((s) => s.clearVehicleFence);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const [confirmClear, setConfirmClear] = useState(false);
  const uploadState = useGeofenceStore((s) => s.uploadState);
  const downloadState = useGeofenceStore((s) => s.downloadState);
  // "Uploaded" only while this drone holds exactly the fence shown here.
  const fenceStatus = useFenceUploadStatus();
  const breachStatus = useGeofenceStore((s) => s.breachStatus);
  const breachCount = useGeofenceStore((s) => s.breachCount);
  const breachType = useGeofenceStore((s) => s.breachType);

  // FENCE_ACTION is vehicle-specific (Copter 4 = Brake or Land, Plane has
  // 0/1/6/7/8); the options come from the vehicle's metadata.
  const { number, choice, bitmaskBits } = useParamFields({ params, hasLoaded, setLocalValue }, paramMeta);
  const fenceType = params.get("FENCE_TYPE") ?? 0;
  const altitude = (name: string) => params.get(name) ?? null;

  const hasCeiling = (fenceType & FENCE_TYPE_BITS.ALT_MAX) !== 0;
  const hasFloor = (fenceType & FENCE_TYPE_BITS.ALT_MIN) !== 0;
  const hasAltFence = hasCeiling || hasFloor;
  const hasCircleFence = (fenceType & FENCE_TYPE_BITS.CIRCLE) !== 0;
  const hasPolygonFence = (fenceType & FENCE_TYPE_BITS.POLYGON) !== 0;
  const hasDirty = dirtyParams.size > 0;

  const handleUpload = useCallback(async () => {
    if (checkFenceUpload(currentFenceUploadPlan()).crossesFence) {
      toast(tSend("fenceCrossed"), "error");
      return;
    }
    const result = await uploadFence();
    toast(result.message, result.success ? "success" : "error");
  }, [uploadFence, toast, tSend]);

  const handleDownload = useCallback(async () => {
    const result = await downloadFence();
    toast(result.message, result.success ? "success" : "error");
  }, [downloadFence, toast]);

  const handleClearVehicleFence = useCallback(async () => {
    setConfirmClear(false);
    const result = await clearVehicleFence();
    toast(result.message, result.success ? "success" : "error");
  }, [clearVehicleFence, toast]);

  const breachLabel = breachType === 0 ? t("breachNone") : breachType === 1 ? t("breachMinAlt") : breachType === 2 ? t("breachMaxAlt") : t("breachBoundary");

  return (
    <ArmedWarningBanner>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-6">
          <PanelHeader title={t("title")} subtitle={t("subtitle")}
            icon={<Shield size={16} />} loading={loading} loadProgress={loadProgress}
            hasLoaded={hasLoaded} onRead={refresh} connected={connected} error={error} />

          <FcSection icon={<Shield size={14} />} title={t("enableTitle")} description={t("enableDesc")}>
            <FenceEnableToggle label={pl("FENCE_ENABLE")} value={params.get("FENCE_ENABLE")} loaded={hasLoaded} onChange={(v) => setLocalValue("FENCE_ENABLE", v)} />
          </FcSection>

          <FcSection icon={<MapPin size={14} />} title={t("typeTitle")} description={t("typeDesc")}>
            <FenceTypeBits bits={bitmaskBits("FENCE_TYPE")} value={params.get("FENCE_TYPE")} loaded={hasLoaded} onChange={(v) => setLocalValue("FENCE_TYPE", v)} />
          </FcSection>

          {hasCircleFence && (
            <FcSection icon={<Circle size={14} />} title={t("circleTitle")} description={t("circleDesc")}>
              {number("FENCE_RADIUS", t("maxRadius"), { min: 0, step: 10, unit: "m" })}
              {number("FENCE_MARGIN", t("warningMargin"), { min: 0, step: 1, unit: "m" })}
            </FcSection>
          )}

          {hasAltFence && (
            <FcSection icon={<ArrowUp size={14} />} title={t("altTitle")} description={t("altDesc")}>
              {hasCeiling && number("FENCE_ALT_MAX", t("maxAltitude"), { min: 0, step: 5, unit: "m" })}
              {hasFloor && number("FENCE_ALT_MIN", t("minAltitude"), { min: -100, step: 0.5, unit: "m" })}
              <AltitudeBandViz altMin={hasFloor ? altitude("FENCE_ALT_MIN") : null} altMax={hasCeiling ? altitude("FENCE_ALT_MAX") : null} />
            </FcSection>
          )}

          {hasPolygonFence && (
            <FcSection icon={<MapPin size={14} />} title={t("polygonTitle")} description={t("polygonDesc")}>
              <div className="text-xs text-text-secondary">{t("polygonVertices")} <span className="font-mono text-text-primary">{params.get("FENCE_TOTAL") ?? "—"}</span></div>
              <div className="flex gap-2 mt-2">
                <button onClick={handleUpload}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-border-default transition-colors text-text-primary hover:bg-bg-tertiary cursor-pointer">
                  <Upload size={10} />{uploadState === "uploading" ? t("uploading") : t("uploadPoints")}
                </button>
                <button onClick={handleDownload} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-border-default text-text-primary hover:bg-bg-tertiary transition-colors cursor-pointer">
                  <Download size={10} />{downloadState === "downloading" ? t("downloading") : t("downloadPoints")}
                </button>
                <button onClick={() => setConfirmClear(true)} disabled={isHardBlocked} title={hardBlockMessage || undefined}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-border-default text-status-error hover:bg-bg-tertiary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                  <Trash2 size={10} />{t("removeFromAircraft")}
                </button>
              </div>
              {fenceStatus === "on-aircraft" && <p className="text-[10px] font-mono text-status-success mt-1">{t("pointsUploaded")}</p>}
              {fenceStatus === "older-on-aircraft" && <p className="text-[10px] font-mono text-status-warning mt-1">{t("olderOnAircraft")}</p>}
              {downloadState === "downloaded" && <p className="text-[10px] font-mono text-status-success mt-1">{t("pointsDownloaded")}</p>}
            </FcSection>
          )}
          <ConfirmDialog
            open={confirmClear}
            onConfirm={() => { void handleClearVehicleFence(); }}
            onCancel={() => setConfirmClear(false)}
            title={t("removeTitle")}
            message={t("removeMessage")}
            confirmLabel={t("removeConfirm")}
            variant="danger"
          />

          <FcSection icon={<MapPin size={14} />} title={t("zonesTitle")} description={t("zonesDesc")}>
            {zones.length === 0 && <p className="text-[10px] text-text-tertiary">{t("noZones")}</p>}
            {zones.map((zone) => (
              <div key={zone.id} className="flex items-center justify-between py-1.5 border-b border-border-default last:border-0">
                <div className="flex items-center gap-2">
                  <span className={cn("w-2.5 h-2.5 rounded-full", zone.role === "inclusion" ? "bg-status-success" : "bg-status-error")} />
                  <span className="text-xs text-text-primary font-mono">{zone.role === "inclusion" ? t("incl") : t("excl")} {t(`zoneType.${zone.type}`)}</span>
                  <span className="text-[10px] text-text-tertiary">{zone.type === "polygon" ? t("points", { count: zone.polygonPoints.length }) : `${Math.round(zone.circleRadius)}m`}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => toggleZoneRole(zone.id)} className="p-1 text-text-tertiary hover:text-text-primary transition-colors" title={t("toggleRole")}><ToggleLeft size={12} /></button>
                  <button onClick={() => removeZone(zone.id)} className="p-1 text-text-tertiary hover:text-status-error transition-colors" title={t("removeZone")}><Trash2 size={12} /></button>
                </div>
              </div>
            ))}
            <div className="flex gap-2 mt-2">
              <button onClick={() => addZone({ role: "inclusion", type: "polygon", polygonPoints: [], circleCenter: null, circleRadius: 100 })}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-colors bg-status-success/10 border-status-success/30 text-status-success hover:bg-status-success/20">
                <Plus size={10} />{t("inclusion")}
              </button>
              <button onClick={() => addZone({ role: "exclusion", type: "polygon", polygonPoints: [], circleCenter: null, circleRadius: 100 })}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-colors bg-status-error/10 border-status-error/30 text-status-error hover:bg-status-error/20">
                <Plus size={10} />{t("exclusion")}
              </button>
            </div>
          </FcSection>

          <FcSection icon={<Shield size={14} />} title={t("breachActionTitle")} description={t("breachActionDesc")}>
            {choice("FENCE_ACTION", t("breachActionTitle"))}
          </FcSection>

          {breachStatus > 0 && (
            <FcSection icon={<Shield size={14} />} title={t("breachActiveTitle")} description={t("breachActiveDesc")}>
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-status-error animate-pulse" />
                <div>
                  <p className="text-xs text-status-error font-medium">{t("breach", { label: breachLabel })}</p>
                  <p className="text-[10px] text-text-tertiary font-mono">{t("totalBreaches", { count: breachCount })}</p>
                </div>
              </div>
            </FcSection>
          )}

          <PanelSaveBar
            saveLabel="saveToRam"
            onSave={handleSave}
            saving={saving}
            saveDisabled={!hasDirty}
            showFlash={hasRamWrites}
            onFlash={handleFlash}
            flashing={flashing}
            showUnsavedHint={hasDirty}
          />
        </div>
      </div>
    </ArmedWarningBanner>
  );
}
