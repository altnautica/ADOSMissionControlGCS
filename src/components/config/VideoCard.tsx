"use client";

/**
 * @module config/VideoCard
 * @description The picture this app last received, and the way to the encoder
 * settings, which live on each node's Cameras page.
 * @license GPL-3.0-only
 */

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { StatRow } from "@/components/ui/stat";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useUiStore } from "@/stores/ui-store";
import { useVideoStore } from "@/stores/video-store";

export function VideoCard() {
  const t = useTranslations("video");
  const router = useRouter();
  const resolution = useVideoStore((s) => s.resolution);
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const droneName = useFleetDrones((drones) =>
    droneId ? (drones.find((d) => d.id === droneId)?.name ?? null) : null,
  );

  const openCameras = () => {
    const ui = useUiStore.getState();
    ui.setPendingDetailTab("agent");
    ui.setPendingAgentPanel("cameras");
    router.push("/");
  };

  return (
    <Card
      title={t("title")}
      help={t("encoderSettingsOnNode")}
      state={resolution || droneName ? "ready" : "empty"}
      emptyText={t("noneReceived")}
    >
      <StatRow label={t("currentResolution")} value={resolution} />
      {droneName && (
        <SettingRow label={t("encoderLabel")}>
          <Button variant="secondary" size="sm" className="pointer-coarse:min-h-12" icon={<Camera size={12} />} onClick={openCameras}>
            {t("openCameras", { drone: droneName })}
          </Button>
        </SettingRow>
      )}
    </Card>
  );
}
