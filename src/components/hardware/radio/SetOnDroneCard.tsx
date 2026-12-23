"use client";

/**
 * @module hardware/radio/SetOnDroneCard
 * @description Transmit power, link tuning and calibration belong to the end
 * that transmits the video, which is the drone. On a ground station this card
 * says so and links to the Link page of each drone it carries.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Plane } from "lucide-react";
import { openAgentPage } from "@/components/command/nodes/open-agent-page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { extractLinkedPeers } from "@/lib/agent/relayed-peers";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";

const NAMES_EQUAL = fleetFieldsEqual(["name", "directDeviceId"]);

export function SetOnDroneCard({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("hardware.radio.setOnDrone");
  const status = useCommandFleetStore((s) => (nodeDeviceId ? s.nodeStatuses[nodeDeviceId] : undefined));
  const drones = useFleetDrones(selectFleet, NAMES_EQUAL);
  const peers = extractLinkedPeers(status);

  return (
    <Card title={t("title")} bodyClassName="gap-3">
      <p className="text-xs text-text-secondary">{t("body")}</p>
      {peers.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t("none")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {peers.map(({ deviceId }) => {
            const nodeId = nodeIdForDevice(deviceId);
            const row = drones.find((d) => d.id === nodeId || d.directDeviceId === deviceId);
            return (
              <Button
                key={deviceId}
                variant="secondary"
                size="sm"
                icon={<Plane size={12} />}
                onClick={() => openAgentPage("radio", row?.id ?? nodeId)}
              >
                {t("open", { name: row?.name ?? deviceId })}
              </Button>
            );
          })}
        </div>
      )}
    </Card>
  );
}
