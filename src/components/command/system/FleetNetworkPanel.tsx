"use client";

/**
 * @module FleetNetworkPanel
 * @description The radio peers this node reports hearing (`linked_peers` of its
 * status), with the signal, role and channel each was heard on and how long
 * ago. An empty list is not evidence that no peer exists, so it says only that
 * none was reported.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Network } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ageLabel } from "@/components/command/nodes/ground-station/CarriedDronesTab";
import { useClockTick } from "@/lib/agent/freshness";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { extractLinkedPeers } from "@/lib/agent/relayed-peers";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { useClockStore } from "@/stores/clock-store";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";

/** Rows only resolve a peer to its name. */
const PEER_FLEET_EQUAL = fleetFieldsEqual(["name", "directDeviceId"]);

export function FleetNetworkPanel({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const tq = useTranslations("command.fleetNetworkPanel");
  const t = useTranslations("fleetNetwork");
  const tHeard = useTranslations("groundStationOverview.carriedDrones");
  const status = useCommandFleetStore((s) => (nodeDeviceId ? s.nodeStatuses[nodeDeviceId] : undefined));
  const drones = useFleetDrones(selectFleet, PEER_FLEET_EQUAL);
  // The ages run on the shared clock, so a silent peer ages without a new status.
  useClockTick();
  const now = useClockStore((s) => s.now);
  const peers = extractLinkedPeers(status);

  return (
    <Card
      title={peers.length > 0 ? `${tq("fleetNetwork")} (${peers.length})` : tq("fleetNetwork")}
      icon={Network}
      state={peers.length === 0 ? "empty" : "ready"}
      emptyText={t("noPeers")}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border-default text-2xs text-text-tertiary">
              <th className="text-left py-1.5 pr-3 font-medium">{t("peerName")}</th>
              <th className="text-left py-1.5 pr-3 font-medium">{t("role")}</th>
              <th className="text-right py-1.5 pr-3 font-medium">{t("signal")}</th>
              <th className="text-right py-1.5 pr-3 font-medium">{t("channel")}</th>
              <th className="text-right py-1.5 font-medium">{t("lastHeard")}</th>
            </tr>
          </thead>
          <tbody>
            {peers.map((peer) => {
              const nodeId = nodeIdForDevice(peer.deviceId);
              const name = drones.find((d) => d.id === nodeId || d.directDeviceId === peer.deviceId)?.name;
              const heardAt = peer.seenAtUnix ? peer.seenAtUnix * 1000 : null;
              return (
                <tr key={peer.deviceId} className="border-b border-border-default last:border-b-0">
                  <td className="py-1.5 pr-3">
                    <div className="flex items-center gap-2">
                      {name && <span className="text-text-primary font-medium">{name}</span>}
                      <span className="text-2xs text-text-tertiary font-mono">{peer.deviceId}</span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-3 text-text-secondary">{peer.role ?? NO_DATA_GLYPH}</td>
                  {/* An unreported signal is not 0 dBm, which reads as a perfect link. */}
                  <td className="py-1.5 pr-3 text-right font-mono text-text-secondary">
                    {peer.rssiDbm == null ? NO_DATA_GLYPH : `${peer.rssiDbm} dBm`}
                  </td>
                  <td className="py-1.5 pr-3 text-right font-mono text-text-secondary">
                    {peer.channel ?? NO_DATA_GLYPH}
                  </td>
                  <td className="py-1.5 text-right text-text-tertiary">{ageLabel(heardAt, now, tHeard)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
