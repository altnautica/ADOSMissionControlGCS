"use client";

/**
 * @module fc/gimbal/CameraTools
 * @description Taking photos from the page, once or every few seconds, and
 * the distance between photos that gives a survey its overlap. The count is
 * of photos the vehicle acknowledged.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Aperture, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumericField } from "@/components/ui/numeric-field";
import { useToast } from "@/components/ui/toast";
import { FcGroups } from "@/components/fc/workbench/FcPage";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import type { DroneProtocol } from "@/lib/protocol/types";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { photoDistance } from "./photo-footprint";

const USUAL_FOV = 60;

export function CameraTools({ values, set }: FcVisualProps) {
  const protocol = useDroneManager(selectSelectedProtocol);
  const fitted = (values.get("CAM1_TYPE") ?? values.get("TRIG_MODE") ?? 0) !== 0;
  if (!protocol || !fitted) return null;
  const distanceParam = ["CAM1_TRIGG_DIST", "TRIG_DISTANCE"].find((param) => values.has(param));
  return (
    <FcGroups count={distanceParam ? 2 : 1}>
      {/* A series belongs to the vehicle it was started on. */}
      <Shutter key={protocol.getVehicleInfo()?.systemId ?? 0} protocol={protocol} />
      {distanceParam && (
        <Overlap fov={values.get("CAM1_VFOV") || values.get("CAM1_HFOV") || USUAL_FOV} onUse={(metres) => set(distanceParam, metres)} />
      )}
    </FcGroups>
  );
}

function Shutter({ protocol }: { protocol: DroneProtocol }) {
  const t = useTranslations("fcCamera");
  const { toast } = useToast();
  const [taken, setTaken] = useState(0);
  const [refused, setRefused] = useState(0);
  const [seconds, setSeconds] = useState(5);
  const [running, setRunning] = useState(false);

  const shoot = useCallback(async () => {
    const result = await protocol.cameraTrigger();
    if (result.success) setTaken((n) => n + 1);
    else setRefused((n) => n + 1);
    return result;
  }, [protocol]);
  useEffect(() => {
    if (!running) return;
    let failing = false;
    const fire = async () => {
      const result = await shoot();
      // One message when the camera starts refusing; the count beside it goes on.
      if (!result.success && !failing) toast(result.message || t("refused"), "error");
      failing = !result.success;
    };
    void fire();
    const timer = setInterval(() => void fire(), seconds * 1000);
    return () => clearInterval(timer);
  }, [running, seconds, shoot, toast, t]);

  return (
    <Card
      title={t("shutter")}
      className="h-auto"
      trailing={
        <span className="text-xs tabular-nums text-text-tertiary">
          <span>{t("taken", { count: taken })}</span>
          {refused > 0 && <span className="ml-2 text-status-warning">{t("notTaken", { count: refused })}</span>}
        </span>
      }
    >
      <Button
        variant="secondary"
        className="self-start"
        icon={<Aperture size={14} aria-hidden />}
        onClick={() => void shoot().then((result) => {
          if (!result.success) toast(result.message || t("refused"), "error");
        })}
      >
        {t("takePhoto")}
      </Button>
      <div className="mt-3 flex items-end gap-2">
        <div className="w-28">
          <NumericField label={t("photoEvery")} unit="s" min={1} step="any" value={seconds} disabled={running} onCommit={setSeconds} />
        </div>
        <Button variant={running ? "danger" : "secondary"} icon={<Timer size={14} aria-hidden />} aria-pressed={running} onClick={() => setRunning(!running)}>
          {running ? t("stop") : t("start")}
        </Button>
      </div>
    </Card>
  );
}

function Overlap({ fov: lens, onUse }: { fov: number; onUse: (metres: number) => void }) {
  const t = useTranslations("fcCamera");
  const [height, setHeight] = useState(50);
  const [typedFov, setTypedFov] = useState<number>();
  const [overlap, setOverlap] = useState(70);
  const fov = typedFov ?? lens;
  const metres = photoDistance(height, fov, overlap);
  return (
    <Card title={t("overlap")} help={t("overlapHelp")} className="h-auto" bodyClassName="@container">
      <div className="grid grid-cols-3 items-end gap-3">
        <NumericField label={t("height")} unit="m" min={1} step="any" value={height} onCommit={setHeight} />
        <NumericField label={t("fov")} unit="°" min={1} max={179} step="any" value={fov} onCommit={setTypedFov} />
        <NumericField label={t("share")} unit="%" min={0} max={99} step="any" value={overlap} onCommit={setOverlap} />
      </div>
      {metres !== null && (
        <Button variant="secondary" className="mt-3 self-start" onClick={() => onUse(Number(metres.toFixed(1)))}>
          {t("useDistance", { m: metres.toFixed(1) })}
        </Button>
      )}
    </Card>
  );
}
