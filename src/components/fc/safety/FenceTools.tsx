"use client";

/**
 * @module fc/safety/FenceTools
 * @description What the Geofence page does besides editing parameters: the
 * drawn zones, sending them to the vehicle or reading them back, and a breach
 * while one is active. ArduPilot only; PX4's zones are sent from the planner.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftRight, Download, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { FcGroups } from "@/components/fc/workbench/FcPage";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { useFenceUploadStatus } from "@/hooks/use-upload-status";
import { checkFenceUpload, currentFenceUploadPlan } from "@/lib/planner/fence-upload-guard";
import { cn } from "@/lib/utils";
import { useGeofenceStore } from "@/stores/geofence-store";

/** FENCE_BREACH of FENCE_STATUS. */
const BREACH = ["breachNone", "breachMinAlt", "breachMaxAlt"] as const;

export function FenceTools({ values }: FcVisualProps) {
  const { firmwareType } = useFirmwareCapabilities();
  if (!firmwareType?.startsWith("ardupilot")) return null;
  return <ArduPilotFenceTools stored={values.get("FENCE_TOTAL")} />;
}

function ArduPilotFenceTools({ stored }: { stored: number | undefined }) {
  const t = useTranslations("geofence.panel");
  const tSend = useTranslations("planner.send");
  const { toast } = useToast();
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const {
    zones, addZone, removeZone, toggleZoneRole, uploadFence, downloadFence, clearVehicleFence,
    uploadState, downloadState, breachStatus, breachCount, breachType,
  } = useGeofenceStore();
  // "On the aircraft" only while this drone holds exactly the fence shown here.
  const fenceStatus = useFenceUploadStatus();
  const [confirmClear, setConfirmClear] = useState(false);

  const report = async (work: Promise<{ success: boolean; message: string }>) => {
    const result = await work;
    toast(result.message, result.success ? "success" : "error");
  };
  const upload = () => {
    if (checkFenceUpload(currentFenceUploadPlan()).crossesFence) toast(tSend("fenceCrossed"), "error");
    else void report(uploadFence());
  };
  const add = (role: "inclusion" | "exclusion") =>
    addZone({ role, type: "polygon", polygonPoints: [], circleCenter: null, circleRadius: 100 });

  return (
    <>
      <FcGroups count={breachStatus > 0 ? 3 : 2}>
        {breachStatus > 0 && (
          <Card title={t("breachActiveTitle")} className="h-auto border-status-error/50">
            <p className="text-ui font-medium text-status-error">{t("breach", { label: t(BREACH[breachType] ?? "breachBoundary") })}</p>
            <p className="text-xs tabular-nums text-text-secondary">{t("totalBreaches", { count: breachCount })}</p>
          </Card>
        )}
        <Card title={t("zonesTitle")} help={t("zonesDesc")} className="h-auto">
          {zones.length === 0 && <p className="py-1 text-xs text-text-tertiary">{t("noZones")}</p>}
          <ul>
            {zones.map((zone) => (
              <li key={zone.id} className="flex min-h-9 items-center gap-2 text-ui">
                <span className={cn("size-2 shrink-0 rounded-full", zone.role === "inclusion" ? "bg-status-success" : "bg-status-error")} />
                <span className="text-text-primary">{t(zone.role)}</span>
                <span className="truncate text-text-tertiary">
                  {t(`zoneType.${zone.type}`)}, {zone.type === "polygon" ? t("points", { count: zone.polygonPoints.length }) : `${Math.round(zone.circleRadius)} m`}
                </span>
                <span className="ml-auto flex shrink-0">
                  <Button variant="ghost" size="icon" aria-label={t("toggleRole")} title={t("toggleRole")} onClick={() => toggleZoneRole(zone.id)}>
                    <ArrowLeftRight size={14} aria-hidden />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("removeZone")} title={t("removeZone")} onClick={() => removeZone(zone.id)}>
                    <Trash2 size={14} aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => add("inclusion")}>{t("inclusion")}</Button>
            <Button variant="secondary" size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => add("exclusion")}>{t("exclusion")}</Button>
          </div>
        </Card>
        <Card title={t("storedTitle")} help={t("storedDesc")} className="h-auto">
          <dl className="flex min-h-9 items-center justify-between text-ui">
            <dt className="text-text-secondary">{t("polygonVertices")}</dt>
            <dd className="font-mono text-text-primary">{stored ?? "—"}</dd>
          </dl>
          <div className="mt-1 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Upload size={14} aria-hidden />} loading={uploadState === "uploading"} onClick={upload}>
              {t("uploadPoints")}
            </Button>
            <Button variant="secondary" size="sm" icon={<Download size={14} aria-hidden />} loading={downloadState === "downloading"} onClick={() => void report(downloadFence())}>
              {t("downloadPoints")}
            </Button>
            <Button variant="ghost" size="sm" className="text-status-error" icon={<Trash2 size={14} aria-hidden />} disabled={isHardBlocked} title={hardBlockMessage || undefined} onClick={() => setConfirmClear(true)}>
              {t("removeFromAircraft")}
            </Button>
          </div>
          {fenceStatus === "on-aircraft" && <p className="mt-2 text-xs text-status-success">{t("pointsUploaded")}</p>}
          {fenceStatus === "older-on-aircraft" && <p className="mt-2 text-xs text-status-warning">{t("olderOnAircraft")}</p>}
          {downloadState === "downloaded" && <p className="mt-2 text-xs text-status-success">{t("pointsDownloaded")}</p>}
        </Card>
      </FcGroups>
      <ConfirmDialog
        open={confirmClear}
        onConfirm={() => {
          setConfirmClear(false);
          void report(clearVehicleFence());
        }}
        onCancel={() => setConfirmClear(false)}
        title={t("removeTitle")}
        message={t("removeMessage")}
        confirmLabel={t("removeConfirm")}
        variant="danger"
      />
    </>
  );
}
