"use client";

/**
 * @module fc/gimbal/GimbalTools
 * @description Moving the gimbal by hand from the page: its mode now, the
 * angle it holds, and a place on the ground to look at. A command the vehicle
 * turned down says so.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumericField } from "@/components/ui/numeric-field";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/components/ui/toast";
import { FcGroups } from "@/components/fc/workbench/FcPage";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import type { CommandResult } from "@/lib/protocol/types";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { mountLimits } from "./mount-limits";

/** MAV_MOUNT_MODE, in code order. */
const MODES = ["retract", "neutral", "mavlink", "stick", "place", "vehicle", "home"] as const;
const MAVLINK_TARGETING = "2";

export function GimbalTools({ values }: FcVisualProps) {
  const t = useTranslations("fcGimbal");
  const { toast } = useToast();
  const protocol = useDroneManager(selectSelectedProtocol);
  const [pitch, setPitch] = useState(0);
  const [yaw, setYaw] = useState(0);
  const [mode, setMode] = useState(MAVLINK_TARGETING);
  const [lat, setLat] = useState<number>();
  const [lon, setLon] = useState<number>();
  const [alt, setAlt] = useState(0);
  const [busy, setBusy] = useState<"mode" | "place" | null>(null);

  const mounted = values.has("MNT1_TYPE") ? values.get("MNT1_TYPE") !== 0 : (values.get("MNT_MODE_IN") ?? -1) !== -1;
  if (!protocol || !mounted) return null;
  const camera = protocol.facets.camera;

  // The mount's own limits when it reports them, never past what the command takes.
  const reach = (axis: "pitch" | "yaw", widest: number) => {
    const limits = mountLimits(values, axis);
    return { min: Math.max(limits?.min ?? -widest, -widest), max: Math.min(limits?.max ?? widest, widest) };
  };
  const aim = async (toPitch: number, toYaw: number) => {
    const result = await protocol.setGimbalAngle(toPitch, 0, toYaw);
    if (!result.success) toast(result.message || t("angleRefused"), "error");
  };
  const send = async (what: "mode" | "place", work: Promise<CommandResult>, done: string, refused: string) => {
    setBusy(what);
    const result = await work.finally(() => setBusy(null));
    toast(result.success ? done : result.message || refused, result.success ? "success" : "error");
  };
  const release = () => void aim(pitch, yaw);

  return (
    <FcGroups count={camera ? 2 : 1}>
      <Card title={t("aim")} help={t("aimHelp")} className="h-auto">
        {([
          { axis: "pitch", value: pitch, set: setPitch, ...reach("pitch", 90) },
          { axis: "yaw", value: yaw, set: setYaw, ...reach("yaw", 180) },
        ] as const).map(({ axis, value, set, min, max }) => (
          <div key={axis} className="flex min-h-9 items-center gap-3 text-ui">
            <span className="w-14 shrink-0 text-text-secondary">{t(axis)}</span>
            <Slider label={t(axis)} min={min} max={max} value={value} valueText={`${value}°`} onChange={set} onPointerUp={release} onKeyUp={release} />
            <span className="w-12 shrink-0 text-right font-mono tabular-nums text-text-primary">{value}°</span>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          className="mt-1 self-start"
          onClick={() => {
            setPitch(0);
            setYaw(0);
            void aim(0, 0);
          }}
        >
          {t("center")}
        </Button>
        {camera && (
          <div className="mt-3 flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Select label={t("modeToSet")} options={MODES.map((name, code) => ({ value: String(code), label: t(`mode.${name}`) }))} value={mode} onChange={setMode} />
            </div>
            <Button variant="secondary" loading={busy === "mode"} onClick={() => void send("mode", camera.setGimbalMode(Number(mode)), t("modeSet"), t("modeRefused"))}>
              {t("setMode")}
            </Button>
          </div>
        )}
      </Card>
      {camera && (
        <Card title={t("lookAt")} help={t("lookAtHelp")} className="h-auto" bodyClassName="@container">
          <div className="grid items-end gap-3 @min-[420px]:grid-cols-2">
            <NumericField label={t("latitude")} step="any" min={-90} max={90} value={lat} onCommit={setLat} />
            <NumericField label={t("longitude")} step="any" min={-180} max={180} value={lon} onCommit={setLon} />
            <NumericField label={t("altitude")} step="any" unit="m" value={alt} onCommit={setAlt} />
            <Button
              variant="secondary"
              disabled={lat === undefined || lon === undefined}
              loading={busy === "place"}
              onClick={() => void send("place", camera.setGimbalROI(lat!, lon!, alt), t("placeSet"), t("placeRefused"))}
            >
              {t("look")}
            </Button>
          </div>
        </Card>
      )}
    </FcGroups>
  );
}
