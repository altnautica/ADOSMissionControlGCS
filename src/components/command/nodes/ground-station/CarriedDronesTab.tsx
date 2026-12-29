"use client";

/**
 * @module ground-station/CarriedDronesTab
 * @description Renders the "Carried drones" surface for a ground-station node:
 * the aircraft this box is relaying, when each was last actually heard, and
 * what authority this ground node holds over it.
 *
 * Reach was only ever modelled drone-side — from the drone's panel you can see
 * which ground node carries it, but standing on the ground node, the node
 * physically holding the radio, there was nothing but a single monospace
 * device id on the overview. "Why can't I reach the drone" was undiagnosable
 * from the half of the link that would answer it.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { NodeGlyph } from "@/components/command/nodes/node-glyph";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneManager } from "@/stores/drone-manager";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useClockStore } from "@/stores/clock-store";
import { useClockTick } from "@/lib/agent/freshness";
import { carriedDrones } from "@/lib/agent/relayed-peers";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { agentEffProfile } from "@/lib/nodes/node-profile";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useUiStore } from "@/stores/ui-store";
import { Page } from "@/components/ui/page";
import { StatusDot } from "@/components/ui/status-dot";
import { SelectDroneButton } from "./SelectDroneButton";

/** Carried-drone rows only resolve a peer to its node id, name and kind. */
const CARRIED_FLEET_EQUAL = fleetFieldsEqual(["name", "directDeviceId", "profile", "frameType"]);

/** Beyond this, a peer decode is history rather than a live link. */
const HEARD_FRESH_MS = 60_000;

/** How long ago a peer was heard (`at`, epoch ms); `t` reads this tab's catalogue. */
export function ageLabel(
  at: number | null,
  now: number,
  t: (k: string, v?: Record<string, string | number>) => string,
): string {
  if (at === null) return t("neverHeard");
  const secs = Math.max(0, Math.round((now - at) / 1000));
  if (secs < 60) return t("heardSecondsAgo", { seconds: secs });
  return t("heardMinutesAgo", { minutes: Math.round(secs / 60) });
}

export function CarriedDronesTab({
  nodeDeviceId,
}: {
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("groundStationOverview.carriedDrones");
  const status = useCommandFleetStore((s) =>
    nodeDeviceId ? s.nodeStatuses[nodeDeviceId] : undefined,
  );
  const fleet = useFleetMembersStore((s) => (nodeDeviceId ? s.byGround[nodeDeviceId] : undefined));
  const drones = useFleetDrones(selectFleet, CARRIED_FLEET_EQUAL);
  // Whether the GCS holds this ground node's LAN credentials. That, and only
  // that, is what makes the relay-proxy route usable — so it is what decides
  // the authority sentence below.
  const groundPairedLocally = useLocalNodesStore((s) =>
    nodeDeviceId ? s.nodes.some((n) => n.deviceId === nodeDeviceId) : false,
  );
  const setPendingDetailTab = useUiStore((s) => s.setPendingDetailTab);

  // Ages and the heard dot run on the shared clock, so a silent peer ages out
  // without waiting for another status row.
  useClockTick();
  const now = useClockStore((s) => s.now);

  const peers = carriedDrones(status, fleet);
  // Only a drone the station lists can be selected on it.
  const inFleet = (deviceId: string) =>
    groundPairedLocally && fleet?.doc.members.some((m) => m.device_id === deviceId) === true;

  return (
    <Page
      variant="wide"
      title={t("title")}
      help={
        <>
          <p>{t("description")}</p>
          <p className="mt-1.5">{t("hint")}</p>
        </>
      }
    >
      {peers.length > 0 && (
        <p className="mb-3 text-xs text-text-secondary">
          {groundPairedLocally ? t("authorityFull") : t("authorityNotPaired")}
        </p>
      )}
      {peers.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {peers.map((peer) => {
            const nodeId = nodeIdForDevice(peer.deviceId);
            const row = drones.find(
              (d) => d.id === nodeId || d.directDeviceId === peer.deviceId,
            );
            const { seenAt } = peer;
            const heardRecently =
              seenAt !== null && now - seenAt < HEARD_FRESH_MS;
            return (
              <li
                key={peer.deviceId}
                className="rounded-lg border border-border-default bg-bg-secondary p-3"
              >
                <div className="flex items-center gap-2">
                  <NodeGlyph
                    profile={agentEffProfile(row?.profile)}
                    frameType={row?.frameType}
                    size={14}
                    className="shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      useDroneManager
                        .getState()
                        .selectDrone(row?.id ?? nodeId, () => setPendingDetailTab("overview"));
                    }}
                    className="text-ui font-medium text-accent-primary hover:underline cursor-pointer truncate"
                  >
                    {row?.name ?? peer.deviceId}
                  </button>
                  <StatusDot
                    status={heardRecently ? "good" : "offline"}
                    size="xs"
                    label={ageLabel(seenAt, now, t)}
                  />
                  <span className="text-2xs text-text-tertiary">
                    {ageLabel(seenAt, now, t)}
                  </span>
                  {peer.signalDbm !== null && (
                    <span className="text-2xs font-mono text-text-tertiary">
                      {peer.signalDbm} dBm
                    </span>
                  )}
                  {nodeDeviceId && inFleet(peer.deviceId) && (
                    <span className="ml-auto shrink-0">
                      <SelectDroneButton
                        groundDeviceId={nodeDeviceId}
                        deviceId={peer.deviceId}
                        name={row?.name ?? peer.deviceId}
                      />
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
