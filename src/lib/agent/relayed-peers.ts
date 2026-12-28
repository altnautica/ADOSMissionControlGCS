/**
 * @module agent/relayed-peers
 * @description Pure logic for transitive node enrollment: given the
 * directly-paired ground nodes and the drones they report, decide which
 * drones to enroll as `"relayed"` registry nodes and what funneled-feed status
 * to register for each.
 *
 * The field case: the GCS pairs with the ground agent only, but that ground
 * agent carries a fleet. Every drone must appear as its own first-class node
 * reached "through" the ground node, with no pairing step of its own. Two
 * reports name the drones: the radio peers of the ground node's heartbeat
 * (`linkedPeers[]`) and its fleet table, which also lists the drones on its
 * hotspots.
 *
 * Pure and side-effect-free so the enrollment, the funneled-feed gating, the
 * dedupe against a direct pair, and the drop-when-no-longer-relayed are unit
 * testable without any store or React state. The bridge is a thin effect that
 * reads the stores, calls this, and applies the intents.
 *
 * @license GPL-3.0-only
 */

import type {
  CommandNodeStatus,
  LinkedPeer,
} from "@/stores/command-fleet-store";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { resolveAgentVideoUrl } from "@/lib/agent/video-url";
import { memberHeardAt, memberVideoUrl } from "@/lib/agent/fleet-carried";
import type { RelayedPeerStatus } from "@/lib/agent/relayed-status-client";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import type { FleetSlotRow } from "@/lib/api/ground-station/types";
import type { GroundFleet } from "@/stores/ground-station/fleet-members-store";

/** A directly-paired ground node that may be relaying drones. */
export interface RelayGroundNode {
  /** The ground node's agent device id. */
  deviceId: string;
  /** The ground node's canonical `node:<deviceId>` id (the reach hop). */
  nodeId: string;
  /** The ground node's live status (peer, video, radio, freshness), if any. */
  status: CommandNodeStatus | undefined;
  /** True only when the ground node's WFB link is VERIFIED up. Gates the
   * funneled video honestly (a down/unproven link shows no feed). */
  radioUp: boolean;
  /** The most recently polled `relayed/status` peers this ground node
   * reported, keyed by device id. Undefined before the first poll lands. */
  relayedStatusByPeer?: ReadonlyMap<string, RelayedPeerStatus>;
  /** The ground node's fleet slot table, when it could be read. Undefined
   * means unknown (cloud-only station, or the read failed), not empty. */
  fleetSlots?: readonly FleetSlotRow[];
  /** The ground node's fleet table, when one was read. */
  fleet?: GroundFleet;
}

/** One enrollment intent for a drone reached through a ground node. */
export interface RelayedEnrollment {
  /** `node:<peerDeviceId>` — the drone's canonical node id. */
  nodeId: string;
  /** The drone's agent device id. */
  deviceId: string;
  /** `node:<groundDeviceId>` — the ground node this drone is linked through. */
  reachedVia: string;
  /**
   * Epoch ms the drone was last actually OBSERVED over the relay, or `0` when
   * nothing dates an observation. Drives the node's liveness, so `0` reads as
   * offline — the registry's existing "never seen" sentinel.
   */
  lastHeartbeat: number;
  /** WFB RSSI the ground node heard this drone at, in dBm. Null when unknown. */
  peerRssiDbm: number | null;
  /**
   * The funneled-feed status to register under the DRONE node, or undefined
   * when the drone is ALSO paired directly (its own bridge owns the status, so
   * the relay must not clobber the direct video/telemetry). The row carries the
   * drone's peer (the ground node) and — only while the ground link is up — the
   * funneled WHEP feed the ground node relays, so the drone's stream shows under
   * the drone, not the ground station.
   */
  funneledStatus?: CommandNodeStatus;
  /** True when the ground station has actually reported this peer's real
   * identity (its `profile` field). Distinct from `funneledStatus`, which is
   * only present for a relay-only drone. */
  agentIdentityKnown: boolean;
  /** The peer's real reported wire profile, when the ground station knows
   * it; the caller parses it with `parseNodeProfile`. Undefined until an
   * identity snapshot lands. */
  realProfile?: string;
  /** The peer's real reported name, when the ground station knows it.
   * Undefined until an identity snapshot lands — the caller falls back to
   * `Agent <hash>` in that case. */
  realName?: string;
  /** The ground node's fleet table lists the drone and hears its flight
   * controller, so a flight link to it can be asked for. */
  flies: boolean;
  /** The ground node's current fleet table names a link to this drone. */
  linked: boolean;
}

/**
 * The WFB peers a node reports in its `linkedPeers[]` list (a ground node can
 * relay more than one drone). Entries with no device id are dropped.
 */
export function extractLinkedPeers(
  status: CommandNodeStatus | undefined,
): LinkedPeer[] {
  if (!status) return [];
  if (!Array.isArray(status.linkedPeers)) return [];
  return status.linkedPeers.filter(
    (p): p is LinkedPeer =>
      typeof p?.deviceId === "string" && p.deviceId.length > 0,
  );
}

/** One drone a ground node carries, whichever of its reports names it. */
export interface CarriedDrone {
  deviceId: string;
  signalDbm: number | null;
  /** Epoch ms it was last heard, or null when nothing dates it. */
  seenAt: number | null;
}

/** Every drone a ground node carries: its radio peers, then the rest of its
 * fleet table in slot order. */
export function carriedDrones(
  status: CommandNodeStatus | undefined,
  fleet: GroundFleet | undefined,
): CarriedDrone[] {
  const carried = new Map<string, CarriedDrone>();
  for (const peer of extractLinkedPeers(status)) {
    const seenAt = peer.seenAtUnix && peer.seenAtUnix > 0 ? peer.seenAtUnix * 1000 : null;
    carried.set(peer.deviceId, { deviceId: peer.deviceId, signalDbm: peer.rssiDbm ?? null, seenAt });
  }
  for (const member of fleet?.doc.members ?? []) {
    const peer = carried.get(member.device_id);
    const heardAt = Math.max(peer?.seenAt ?? 0, (fleet && memberHeardAt(member, fleet)) ?? 0);
    carried.set(member.device_id, {
      deviceId: member.device_id,
      signalDbm: member.signal_dbm ?? peer?.signalDbm ?? null,
      seenAt: heardAt > 0 ? heardAt : null,
    });
  }
  return [...carried.values()];
}

/**
 * Epoch ms the drone was last demonstrably heard over the relay, or undefined
 * when nothing dates an observation.
 *
 * Two things can date it. The peer's own `seenAtUnix` is a real per-peer decode
 * timestamp and always wins. Failing that, the ground node's report time counts
 * ONLY while its WFB link is verified up, because that is the moment it was
 * provably decoding frames rather than replaying a remembered peer id.
 *
 * Taking the ground node's report time unconditionally is what made a relayed
 * drone's liveness track the GROUND STATION's poll cadence: a ground node that
 * keeps a cached `peerDeviceId` after the radio drops kept re-dating the drone
 * on every one of its own heartbeats, so the drone read online forever. The
 * ground node being alive is not evidence that the drone is (no fabricated reading).
 */
function peerObservedAt(
  peer: LinkedPeer,
  gs: RelayGroundNode,
): number | undefined {
  const seenAt = peer.seenAtUnix;
  if (typeof seenAt === "number" && Number.isFinite(seenAt) && seenAt > 0) {
    return seenAt * 1000;
  }
  return gs.radioUp ? gs.status?.updatedAt : undefined;
}

/**
 * Whether the video a ground station serves without naming a camera is THIS
 * drone's: that is the picture of the drone on the station's own screens. With the slot table in hand
 * the answer is the row's `shown`. Without it, that video can be
 * attributed only when the station reports this drone as its sole peer.
 */
function servesVideoOf(
  slot: FleetSlotRow | undefined,
  gs: RelayGroundNode,
  peerCount: number,
): boolean {
  if (gs.fleetSlots !== undefined) return slot?.shown === true;
  return peerCount === 1;
}

/** Build the funneled-feed status row for a relayed-only drone. Honest: a feed
 * is present only when the ground node serves this drone's video now, and it
 * points at the ground node's own WHEP (the drone has no direct reach).
 *
 * `updatedAt` is the peer-observation time, not the ground node's report time,
 * because this row is the DRONE's status and the fleet projection folds its
 * `updatedAt` into the drone's liveness alongside the presence heartbeat. */
function funneledStatusFor(args: {
  droneDeviceId: string;
  groundDeviceId: string;
  peerRssiDbm: number | null;
  /** Where the ground node serves this drone's video, or null. */
  videoUrl: string | null;
  updatedAt: number;
  /** The compact node-status snapshot the drone pushed to the ground station,
   * from its relayed/status route — undefined until the first poll lands, or
   * when the ground station reports nothing fresh for this peer (absent, not
   * zeroed). */
  relayedStatus?: RelayedPeerStatus;
  /** Its row in the ground station's fleet table. */
  member?: FleetMember;
}): CommandNodeStatus {
  const { droneDeviceId, groundDeviceId, peerRssiDbm, videoUrl, updatedAt, relayedStatus, member } = args;
  const s = relayedStatus?.status;
  const armed = member?.armed ?? undefined;
  const remaining = member?.battery_pct ?? undefined;

  return {
    deviceId: droneDeviceId,
    // The drone's WFB peer IS the ground node it reaches through.
    peerDeviceId: groundDeviceId,
    peerRssiDbm,
    videoState: videoUrl ? "running" : undefined,
    videoWhepUrl: videoUrl ?? undefined,
    updatedAt,
    // Everything below rides the node-status snapshot when the
    // ground station reports one fresh for this peer. `fcConnected` here is
    // the agent's own connected-or-reachable verdict (true for a healthy MSP
    // flight controller too). Left honestly absent rather than
    // guessed when the ground station has no fresh reading at all.
    // A drone on the hotspot pushes no snapshot, but the fleet table says
    // whether it is armed only while its flight controller reports.
    fcConnected: s?.fcConnected ?? (armed === undefined ? undefined : true),
    telemetry:
      armed === undefined && remaining === undefined
        ? undefined
        : { armed, battery: remaining === undefined ? undefined : { remaining } },
    mavlinkAlive: s?.mavlinkAlive,
    fcVariant: s?.fcVariant,
    fcFirmware: s?.fcFirmware,
    cpuPercent: s?.cpuPercent,
    memoryPercent: s?.memoryPercent,
    diskPercent: s?.diskPercent,
    temperature: s?.temperature,
    boardName: s?.boardName,
    boardSoc: s?.boardSoc,
    boardTier: s?.boardTier,
    uptimeSeconds: s?.uptimeSeconds,
    version: s?.agentVersion,
    cameraState:
      s?.cameraState === "ready" || s?.cameraState === "missing" || s?.cameraState === "error"
        ? s.cameraState
        : undefined,
  };
}

/**
 * Plan the transitive enrollments for a set of ground nodes. One intent per
 * distinct drone. When two ground nodes report the same drone, the one whose
 * fleet table names a link to it wins, else the first. A drone that is also
 * directly paired still gets a relay intent (so the row carries both reaches)
 * but no funneled status.
 */
export function planRelayedEnrollment(args: {
  groundNodes: RelayGroundNode[];
  /** Device ids the GCS pairs with directly (cloud + LAN). */
  directlyPairedDeviceIds: ReadonlySet<string>;
}): RelayedEnrollment[] {
  const { groundNodes, directlyPairedDeviceIds } = args;
  const enrollments = new Map<string, RelayedEnrollment>();

  for (const gs of groundNodes) {
    const peers = new Map(extractLinkedPeers(gs.status).map((p) => [p.deviceId, p]));
    const members = new Map(gs.fleet?.doc.members.map((m) => [m.device_id, m]));
    // A ground node never carries itself.
    peers.delete(gs.deviceId);
    members.delete(gs.deviceId);

    for (const droneDeviceId of new Set([...peers.keys(), ...members.keys()])) {
      const peer = peers.get(droneDeviceId);
      const member = members.get(droneDeviceId);
      const linked = member !== undefined && member.bearer !== "none" && gs.fleet?.stale === false;
      const taken = enrollments.get(droneDeviceId);
      if (taken && (taken.linked || !linked)) continue;

      // 0 when nothing dates an observation, so the drone enrolls (the link is
      // real and named) but reads offline until something is actually heard.
      const lastHeartbeat = Math.max(
        (peer && peerObservedAt(peer, gs)) ?? 0,
        (member && gs.fleet && memberHeardAt(member, gs.fleet)) ?? 0,
      );
      const peerRssiDbm =
        typeof peer?.rssiDbm === "number" && Number.isFinite(peer.rssiDbm)
          ? peer.rssiDbm
          : null;
      const relayedStatus = gs.relayedStatusByPeer?.get(droneDeviceId);
      const slot = gs.fleetSlots?.find((r) => r.device_id === droneDeviceId);
      const ownVideo = member ? memberVideoUrl(member, gs.deviceId, gs.status?.lastIp) : null;
      const servedVideo = gs.radioUp && servesVideoOf(slot, gs, peers.size) ? resolveAgentVideoUrl(gs.status) : null;

      enrollments.set(droneDeviceId, {
        nodeId: nodeIdForDevice(droneDeviceId),
        deviceId: droneDeviceId,
        reachedVia: gs.nodeId,
        lastHeartbeat,
        peerRssiDbm,
        // A drone joins the fleet's Wi-Fi by its agent's own request.
        agentIdentityKnown: relayedStatus?.profile !== undefined || member?.bearer === "wifi",
        realProfile: relayedStatus?.profile,
        // The operator renames a drone at its ground station.
        realName: (member?.name !== droneDeviceId && member?.name) || relayedStatus?.name,
        flies: member !== undefined && member.system_id !== null,
        linked,
        funneledStatus: directlyPairedDeviceIds.has(droneDeviceId)
          ? undefined
          : funneledStatusFor({
              droneDeviceId,
              groundDeviceId: gs.deviceId,
              peerRssiDbm,
              videoUrl: ownVideo ?? servedVideo,
              updatedAt: lastHeartbeat,
              relayedStatus,
              member,
            }),
      });
    }
  }

  return [...enrollments.values()];
}
