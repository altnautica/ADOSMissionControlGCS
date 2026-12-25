/**
 * @module fc/session/relayed-links
 * @description The links to drones reached only through a ground station's
 * radio relay. This browser holds no credential for such a drone, only for the
 * station, so each is dialled at the station's own MAVLink WebSocket
 * (`relayed-mavlink-dial`) and its session keyed by the drone's node id. A
 * drone that is also paired directly has an agent link instead.
 *
 * A station republishes every drone of its fleet on that one socket, so a
 * session is confined to its own aircraft: it is dialled only once the
 * station's fleet slot table names the drone's MAVLink system id, and one the
 * station has not named, or that two slots share, gets none.
 *
 * An open session outlives failed polls and missing reports; it ends only on
 * evidence that it is the wrong one (`relayed-sessions`).
 * @license GPL-3.0-only
 */

import { deviceIdFromNodeId, nodeIdForDevice } from "@/lib/agent/node-id";
import { dialRelayedDrone } from "@/lib/agent/relayed-mavlink-dial";
import { planRelayedEnrollment } from "@/lib/agent/relayed-peers";
import { relayedSessionIsOver, type RelayedSession } from "@/lib/agent/relayed-sessions";
import { resolveLocalAgentForDrone } from "@/lib/agent/resolve-agent";
import { nodeRadioUp } from "@/lib/nodes/radio-reach";
import { isDemoMode } from "@/lib/utils";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { onChange, type FcLink, type FcLinkKind } from "./link";

/** How recently a session must have carried bytes to date its drone's presence. */
const HEARD_WITHIN_MS = 10_000;

interface RelayedLink extends FcLink {
  deviceId: string;
  confinedTo: RelayedSession;
}

export function relayedLinks(): FcLinkKind<RelayedLink> {
  /** The drones the stations report now, by node id. */
  let enrolled: ReadonlySet<string> = new Set();

  return {
    subscribe(changed) {
      const offs = [
        onChange(useAgentConnectionStore, (s) => [s.nodeDeviceId], changed),
        onChange(useLocalNodesStore, (s) => [s.nodes], changed),
        onChange(useLiveBaseStore, (s) => [s.base], changed),
        onChange(useCommandFleetStore, (s) => [s.nodeStatuses], changed),
        onChange(useFleetSlotsStore, (s) => [s.byGround], changed),
      ];
      return () => offs.forEach((off) => off());
    },

    links(held) {
      if (isDemoMode()) return null;
      const { nodes } = useLocalNodesStore.getState();
      const { nodeStatuses } = useCommandFleetStore.getState();
      const { byGround } = useFleetSlotsStore.getState();
      const focusedDeviceId = useAgentConnectionStore.getState().nodeDeviceId;
      const directDeviceIds = new Set(nodes.map((n) => n.deviceId));
      const groundNodes = nodes
        .filter((n) => n.profile === "ground-station")
        .map(({ deviceId }) => ({
          deviceId,
          nodeId: nodeIdForDevice(deviceId),
          status: nodeStatuses[deviceId],
          radioUp: nodeRadioUp(nodeStatuses[deviceId]),
          fleetSlots: byGround[deviceId]?.slots,
        }));
      const groundDeviceIds = new Set(groundNodes.map((g) => g.deviceId));

      // Once a session is open, only evidence against it counts.
      const links = [...held.values()].map((link): RelayedLink => ({
        ...link,
        focused: link.deviceId === focusedDeviceId,
        pairKey: resolveLocalAgentForDrone(link.confinedTo.groundDeviceId)?.apiKey ?? null,
        want: relayedSessionIsOver(link.deviceId, link.confinedTo, {
          directDeviceIds,
          groundDeviceIds,
          table: byGround[link.confinedTo.groundDeviceId],
        })
          ? "end"
          : "dial",
      }));

      const enrollments = planRelayedEnrollment({ groundNodes, directlyPairedDeviceIds: directDeviceIds });
      enrolled = new Set(enrollments.map((e) => e.nodeId));
      for (const { nodeId, deviceId, reachedVia, slot } of enrollments) {
        if (held.has(nodeId) || directDeviceIds.has(deviceId)) continue;
        const groundDeviceId = deviceIdFromNodeId(reachedVia);
        const station = groundDeviceId && resolveLocalAgentForDrone(groundDeviceId);
        const systemId = slot?.fc_system_id ?? null;
        if (!groundDeviceId || !station || systemId === null || slot?.system_id_conflict) continue;
        links.push({
          id: nodeId,
          deviceId,
          confinedTo: { systemId, groundDeviceId },
          key: [groundDeviceId, systemId, station.agentUrl, station.apiKey].join("|"),
          want: "dial",
          focused: deviceId === focusedDeviceId,
          pairKey: station.apiKey,
          // A background session never takes the operator's selection.
          session: { ownsFleetRow: false, autoSelect: false },
          dial: async () => {
            // Known once the station has decoded the drone's status; absent,
            // the adapter defaults to MAVLink.
            const fcVariant = useCommandFleetStore.getState().nodeStatuses[deviceId]?.fcVariant;
            const opened = await dialRelayedDrone(station, systemId, fcVariant);
            return (
              opened && {
                ...opened,
                name: `Agent ${deviceId.slice(0, 8)}`,
                meta: { type: "websocket", url: opened.url },
              }
            );
          },
        });
      }
      return links;
    },

    // Bytes arriving on an open session date the drone's presence. The
    // station's beacon can stall while the radio is busy with a large
    // parameter download, though the session itself is live. A transport that
    // delivers garbage counts too; a dead one stops within the window, which
    // leaves the beacon alone to speak for the drone.
    tick(held) {
      const { drones } = useDroneManager.getState();
      for (const id of held) {
        const links = drones.get(id)?.protocol.linkInfo;
        if (!links) continue; // an MSP flight controller: left to the beacon
        const heardAt = Math.max(0, ...links.map((l) => l.lastByteAt));
        if (heardAt > 0 && Date.now() - heardAt < HEARD_WITHIN_MS) {
          useNodeRegistryStore.getState().upsertPresence(id, { lastHeartbeat: Date.now() }, "relayed");
        }
      }
    },

    // The session's own bytes kept the presence of a drone nobody reports.
    ended(id) {
      if (!enrolled.has(id)) useNodeRegistryStore.getState().dropPresence(id, "relayed");
    },
  };
}
