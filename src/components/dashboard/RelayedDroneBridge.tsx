"use client";

/**
 * @module RelayedDroneBridge
 * @description Transitively enrolls every drone a ground station carries as its
 * own first-class node when the GCS pairs with the ground agent only. For each
 * directly-paired ground node that reports a radio peer or a fleet member, this
 * upserts `"relayed"` presence for `node:<peerDeviceId>` (with `reachedVia`
 * naming the ground node) into the canonical registry, and — for a drone that
 * is NOT also paired directly — re-registers the feed the ground node serves
 * for it under the drone node, so the drone's stream shows under the DRONE, not
 * the ground station.
 *
 * The ground-node list is read from the directly-paired stores (pairing +
 * local), NOT the registry, so this bridge's own relayed writes never
 * re-trigger it. The drones come from `command-fleet-store` (the node's
 * `linkedPeers[]` list) and `fleet-members-store`. A later direct
 * pair of the same drone merges onto the same `node:<deviceId>` row — the
 * transitive row upgrades in place (the canonical one-row-per-device dedup); the
 * direct source takes reach precedence and this bridge stops owning the funneled
 * status.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { useDemoFleetStore } from "@/stores/demo-fleet-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import {
  useCommandFleetStore,
  type CommandNodeStatus,
} from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import {
  planRelayedEnrollment,
  type RelayGroundNode,
} from "@/lib/agent/relayed-peers";
import {
  fetchRelayedStatus,
  type RelayedPeerStatus,
} from "@/lib/agent/relayed-status-client";
import { fetchFleetSlots } from "@/lib/agent/fleet-slots-client";
import { resolveLanAgentUrl } from "@/lib/agent/resolve-agent";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { usePoll } from "@/hooks/use-poll";
import { parseNodeProfile } from "@/lib/nodes/node-profile";
import { nodeRadioUp } from "@/lib/nodes/radio-reach";

/** How often each directly-paired ground station is polled for the compact
 * status its relayed drones pushed over the aux lane. Well under the route's
 * own 20s sidecar-staleness gate, so a poll is very unlikely to straddle a
 * restart of the ground station's receive process. */
const RELAYED_STATUS_POLL_MS = 5000;
/** Slower in a hidden page, but never off: relayed sessions live on these rows. */
const HIDDEN_RELAYED_STATUS_POLL_MS = 30_000;

/** The funneled fields this bridge owns on a relayed drone's status row. A write
 * is skipped when every one of them already matches, so the bridge's own
 * writes do not loop. Compares the whole funneled subset rather than a
 * hand-kept field list: the relayed-status poll runs on its own cadence,
 * independent of the peer-observation `updatedAt`, so a change to any single
 * funneled field with an unmoved `updatedAt` must still be written. An object
 * (`telemetry`) is built anew on every plan, so it is compared by its content:
 * by identity it would differ from the bridge's own last write forever. */
function funneledDiffers(
  existing: CommandNodeStatus | undefined,
  funneled: CommandNodeStatus,
): boolean {
  if (!existing) return true;
  return (Object.keys(funneled) as (keyof CommandNodeStatus)[]).some(
    (key) =>
      existing[key] !== funneled[key] &&
      (typeof funneled[key] !== "object" || JSON.stringify(existing[key]) !== JSON.stringify(funneled[key])),
  );
}

export function RelayedDroneBridge() {
  // nodeIds this bridge currently owns relayed presence for, and deviceIds it
  // owns a funneled status row for, so it can drop them when a peer disappears.
  const ownedNodeIds = useRef<Set<string>>(new Set());
  const ownedStatusIds = useRef<Set<string>>(new Set());

  const demoAgents = useDemoFleetStore((s) => s.agents);
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const nodeStatuses = useCommandFleetStore((s) => s.nodeStatuses);
  // Each LAN ground station's fleet slot table (system id per drone, which
  // drone's video it serves), polled beside the relayed status below.
  const slotsByGround = useFleetSlotsStore((s) => s.byGround);
  // Each ground station's fleet table, which also lists the drones on its
  // hotspots; polled by `FleetMembersBridge`.
  const fleetByGround = useFleetMembersStore((s) => s.byGround);

  // The latest relayed/status peers reported by each LAN-paired ground
  // station, keyed by ground deviceId -> (peer deviceId -> status). Populated
  // by the poll effect below; read by the enrollment effect so a relayed
  // drone's flight-controller, service and resource fields come from what the
  // ground station actually decoded off the aux lane, not left permanently
  // absent. Cloud-paired ground stations are not polled here: this is the
  // LAN-direct local-first path, and a cloud ground station has no
  // browser-reachable host to poll directly.
  const [relayedStatusByGround, setRelayedStatusByGround] = useState<
    ReadonlyMap<string, ReadonlyMap<string, RelayedPeerStatus>>
  >(new Map());

  const pollGroundStations = useCallback(async (signal: AbortSignal) => {
    const groundStations = useLocalNodesStore
      .getState()
      .nodes.filter((n) => n.profile === "ground-station");
    const paired = new Set(groundStations.map((gs) => gs.deviceId));
    const slotsStore = useFleetSlotsStore.getState();
    slotsStore.retainGrounds(paired);
    setRelayedStatusByGround((prev) =>
      [...prev.keys()].every((id) => paired.has(id))
        ? prev
        : new Map([...prev].filter(([id]) => paired.has(id))),
    );

    // Each station's answer lands as it arrives: a slow one never holds back
    // the others' drones.
    await Promise.all(
      groundStations.map(async (gs) => {
        const host = resolveLanAgentUrl(gs.deviceId) ?? gs.hostname;
        const [resp, slots] = await Promise.all([
          fetchRelayedStatus(host, gs.apiKey),
          fetchFleetSlots(host, gs.apiKey),
        ]);
        if (signal.aborted) return;
        const byPeer = new Map(resp.peers.map((p) => [p.deviceId, p] as const));
        setRelayedStatusByGround((prev) => new Map(prev).set(gs.deviceId, byPeer));
        slotsStore.setGroundSlots(gs.deviceId, slots);
      }),
    );
  }, []);
  usePoll({
    fn: pollGroundStations,
    intervalMs: RELAYED_STATUS_POLL_MS,
    hiddenIntervalMs: HIDDEN_RELAYED_STATUS_POLL_MS,
  });

  useEffect(() => {
    // Every device the GCS reaches directly (paired here, or simulated in demo mode). A relayed peer that
    // is also directly paired keeps its own bridge-owned status.
    const directDeviceIds = new Set<string>();
    for (const d of demoAgents) directDeviceIds.add(d.deviceId);
    for (const n of localNodes) directDeviceIds.add(n.deviceId);

    // Ground nodes = directly-paired ground-station-profile nodes.
    const groundNodes: RelayGroundNode[] = [];
    const seenGs = new Set<string>();
    const addGs = (deviceId: string, profile: string | undefined) => {
      if (profile !== "ground-station") return;
      if (seenGs.has(deviceId)) return;
      seenGs.add(deviceId);
      const status = nodeStatuses[deviceId];
      groundNodes.push({
        deviceId,
        nodeId: nodeIdForDevice(deviceId),
        status,
        radioUp: nodeRadioUp(status),
        relayedStatusByPeer: relayedStatusByGround.get(deviceId),
        fleetSlots: slotsByGround[deviceId]?.slots,
        fleet: fleetByGround[deviceId],
      });
    };
    for (const d of demoAgents) addGs(d.deviceId, d.profile);
    for (const n of localNodes) addGs(n.deviceId, n.profile);

    const enrollments = planRelayedEnrollment({
      groundNodes,
      directlyPairedDeviceIds: directDeviceIds,
    });

    const registry = useNodeRegistryStore.getState();
    const fleet = useCommandFleetStore.getState();
    const nextNodeIds = new Set<string>();
    const nextStatusIds = new Set<string>();
    const funneledRows: CommandNodeStatus[] = [];

    for (const e of enrollments) {
      nextNodeIds.add(e.nodeId);
      // The registry skips an upsert that changes nothing, so a self-triggered
      // re-run does not churn it.
      // A peer the ground station has no identity snapshot for yet is still
      // an aircraft: a ground station's relayed WFB peers are drones by
      // construction, so that relation names the profile until the snapshot does.
      const relayedProfile = e.realProfile ? parseNodeProfile(e.realProfile) : "drone";
      registry.upsertPresence(
        e.nodeId,
        {
          deviceId: e.deviceId,
          // No name: leave the known one; the fleet projection supplies the
          // placeholder, so a nameless source never overwrites a real name.
          name: e.realName || undefined,
          profile: relayedProfile,
          agentIdentityKnown: e.agentIdentityKnown,
          reachedVia: e.reachedVia,
          lastHeartbeat: e.lastHeartbeat,
        },
        "relayed",
      );

      if (e.funneledStatus) {
        nextStatusIds.add(e.deviceId);
        const existing = fleet.nodeStatuses[e.deviceId];
        const merged: CommandNodeStatus = {
          ...(existing ?? { deviceId: e.deviceId }),
          ...e.funneledStatus,
        };
        if (funneledDiffers(existing, e.funneledStatus)) funneledRows.push(merged);
      }
    }

    if (funneledRows.length > 0) fleet.upsertNodeStatuses(funneledRows);

    // Drop relayed presence for peers no longer reported.
    for (const nodeId of ownedNodeIds.current) {
      if (!nextNodeIds.has(nodeId)) registry.dropPresence(nodeId, "relayed");
    }
    // Remove funneled status rows we own that are no longer relayed-only. A row
    // that graduated to a direct pair is left for its own bridge to own.
    const removed = Array.from(ownedStatusIds.current).filter(
      (id) => !nextStatusIds.has(id) && !directDeviceIds.has(id),
    );
    if (removed.length > 0) fleet.removeNodeStatuses(removed);

    ownedNodeIds.current = nextNodeIds;
    ownedStatusIds.current = nextStatusIds;
  }, [demoAgents, localNodes, nodeStatuses, relayedStatusByGround, slotsByGround, fleetByGround]);

  useEffect(() => {
    const nodeIds = ownedNodeIds.current;
    const statusIds = ownedStatusIds.current;
    return () => {
      const registry = useNodeRegistryStore.getState();
      const fleet = useCommandFleetStore.getState();
      for (const nodeId of nodeIds) registry.dropPresence(nodeId, "relayed");
      if (statusIds.size > 0) fleet.removeNodeStatuses(Array.from(statusIds));
      nodeIds.clear();
      statusIds.clear();
    };
  }, []);

  return null;
}
