"use client";

/**
 * @module use-command-agent-fleet
 * @description Merges paired drones, cloud status rows, and live telemetry
 * into the display model used by the Command all-agent overview.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import {
  useCommandFleetStore,
  type CommandNodeStatus,
  type CommandTelemetrySnapshot,
  type StreamedTelemetry,
} from "@/stores/command-fleet-store";
import { useClockTick } from "@/lib/agent/freshness";
import { normalizeRadio } from "@/stores/agent-capabilities/normalizer";
import { linkStateReach } from "@/lib/nodes/radio-reach";
import { nodeFcReachable } from "@/lib/nodes/fc-reading";
import { knownRemainingPct } from "@/lib/battery";
import { resolveAgentVideoUrl } from "@/lib/agent/video-url";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import {
  nodeLastSeen,
  selectNodeLiveness,
  telemetryValue,
  type CommandAgentLiveness,
} from "@/lib/nodes/presence";
import type { RadioState } from "@/lib/api/ground-station/types";
import type { NodeProfile } from "@/lib/nodes/node-profile";
import { countRunning } from "@/lib/agent/service-state";

export type { CommandAgentLiveness } from "@/lib/nodes/presence";

export type CommandAgentRole = "direct" | "relay" | "receiver" | null;
/** Whether the node has a feed this page can play now. */
export type CommandAgentVideoState = "live" | "unavailable" | "offline";

export interface CommandAgentSummary {
  identity: {
    id: string;
    deviceId: string;
    name: string;
    board?: string;
    tier?: number;
    version?: string;
    lastIp?: string;
  };
  profile: NodeProfile;
  role: CommandAgentRole;
  radio: RadioState | null;
  liveness: CommandAgentLiveness;
  lastSeen: number | null;
  system: {
    cpuPercent: number | null;
    memoryPercent: number | null;
    diskPercent: number | null;
    temperature: number | null;
    fcReachable: boolean;
    serviceCount: number;
    runningServiceCount: number;
  };
  video: {
    state: CommandAgentVideoState;
    whepUrl: string | null;
  };
  telemetry: {
    armed: boolean | null;
    mode: string | null;
    batteryRemaining: number | null;
    batteryVoltage: number | null;
    gpsSatellites: number | null;
    gpsFixType: number | null;
    altitudeRel: number | null;
    groundspeed: number | null;
  };
}

/**
 * Ground-station device ids whose WFB downlink is already funneled under a live
 * relayed drone node. A ground station has no camera of its own — its video IS
 * the drone's downlink it relays — so once that stream shows under the drone
 * (the funneled feed a relayed node carries), rendering the ground station's own
 * tile too would double the identical feed. Only a relayed drone that currently
 * resolves to a playable feed counts: with the ground link down there is no
 * funneled feed to duplicate (and the ground station's own tile is already gated
 * off by the radio-link check). Pure, so the dedup is unit-testable without the
 * store.
 */
export function groundStationsFunneledUnderDrone(
  nodes: readonly FleetNodeEntry[],
  nodeStatuses: Record<string, CommandNodeStatus | undefined>,
): Set<string> {
  const funneled = new Set<string>();
  for (const n of nodes) {
    if (!n.isRelayed || !n.reachedVia) continue;
    const gsDeviceId = deviceIdFromNodeId(n.reachedVia);
    if (!gsDeviceId) continue;
    if (resolveAgentVideoUrl(nodeStatuses[n.deviceId])) funneled.add(gsDeviceId);
  }
  return funneled;
}

const numberOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * One node's telemetry snapshot as the board renders it. The agent publishes a
 * vehicle state before any FC has spoken, and keeps its sentinels in it: mode
 * "" and battery remaining -1 mean "not reported", not a blank mode and a flat
 * pack. They are normalised to null here, once, so no cell renders "-1%" or an
 * empty mode chip and no counter folds an unknown pack into a low-battery tally.
 */
export function normalizeFleetTelemetry(
  telemetry: CommandTelemetrySnapshot | undefined,
): CommandAgentSummary["telemetry"] {
  return {
    armed: typeof telemetry?.armed === "boolean" ? telemetry.armed : null,
    mode: telemetry?.mode ? telemetry.mode : null,
    batteryRemaining: knownRemainingPct(telemetry?.battery?.remaining),
    batteryVoltage: numberOrNull(telemetry?.battery?.voltage),
    gpsSatellites: numberOrNull(telemetry?.gps?.satellites),
    gpsFixType: numberOrNull(telemetry?.gps?.fix_type),
    altitudeRel: numberOrNull(telemetry?.position?.alt_rel),
    groundspeed: numberOrNull(telemetry?.velocity?.groundspeed),
  };
}

/**
 * One node as the fleet surfaces show it, judged at `Date.now()`.
 * `feedFunneled`: this is a ground station whose downlink already shows under a
 * drone ({@link groundStationsFunneledUnderDrone}).
 */
export function summarizeAgent(
  drone: FleetNodeEntry,
  status: CommandNodeStatus | undefined,
  streamed: StreamedTelemetry | undefined,
  feedFunneled: boolean,
): CommandAgentSummary {
  const telemetry = telemetryValue(streamed, status);
  // The same answer the sidebar and the command gates read, so an offline
  // row's dark cells and its disabled controls always agree.
  const liveness: CommandAgentLiveness = selectNodeLiveness(drone._id, drone);
  const profile = drone.profile ?? "drone";
  const radio = status?.radio ? normalizeRadio(status.radio) : null;
  // A ground station has no camera of its own: its video is the downlink it
  // receives over the WFB radio, so it can only be flowing while that link is
  // up. Gate the GS feed on the radio link state so a stale
  // videoState="running" from the agent does not keep a dead feed on screen
  // after the link drops. Only a link classified "up" carries frames: a
  // transmitting-but-unproven link has confirmed no reception, so it has
  // nothing to show, and a missing radio block has no link at all. A drone
  // streams its own camera over LAN/WebRTC independently of WFB, so it is
  // never gated.
  const radioLinkDown =
    profile === "ground-station" && (radio == null || linkStateReach(radio.state) !== "up");
  // When a ground station's downlink is funneled under the drone node, the
  // ground station's own picture is dropped so the feed shows exactly once.
  const whepUrl = radioLinkDown || feedFunneled ? null : resolveAgentVideoUrl(status);
  const services = status?.services ?? [];

  return {
    identity: {
      id: drone._id,
      deviceId: drone.deviceId,
      name: drone.name,
      board: status?.boardName ?? drone.board,
      tier: status?.boardTier ?? drone.tier,
      version: status?.version ?? drone.agentVersion,
      lastIp: status?.lastIp ?? drone.lastIp,
    },
    profile,
    role: drone.role ?? null,
    radio,
    liveness,
    lastSeen: nodeLastSeen(drone, status),
    system: {
      cpuPercent: status?.cpuPercent ?? null,
      memoryPercent: status?.memoryPercent ?? null,
      diskPercent: status?.diskPercent ?? null,
      temperature: status?.temperature ?? null,
      // The reachability verdict, not the raw fcConnected flag: the board
      // cells and the per-node skill context judge the FC through it.
      fcReachable: nodeFcReachable(drone, status),
      serviceCount: services.length,
      runningServiceCount: countRunning(services),
    },
    video: {
      state: liveness === "offline" ? "offline" : liveness === "live" && whepUrl ? "live" : "unavailable",
      whepUrl,
    },
    // A stale or offline node's last snapshot is not a current reading:
    // armed state, battery, mode and position show as unknown until the
    // node is heard from again.
    telemetry: normalizeFleetTelemetry(liveness === "live" ? telemetry : undefined),
  };
}

const LIVE_RANK: Record<CommandAgentLiveness, number> = { live: 0, stale: 1, offline: 2 };
const VIDEO_RANK: Record<CommandAgentVideoState, number> = { live: 0, unavailable: 1, offline: 2 };

export function useCommandAgentFleet(pairedDrones: FleetNodeEntry[]): CommandAgentSummary[] {
  const nodeStatuses = useCommandFleetStore((s) => s.nodeStatuses);
  const telemetryByDeviceId = useCommandFleetStore((s) => s.telemetryByDeviceId);
  // Liveness and the video state derive from Date.now() against each agent's
  // lastSeen. Without a changing dependency the memo never re-runs, so a dead
  // agent stays "live". The 1Hz shared clock tick forces a re-derivation every
  // second so liveness can go live -> stale -> offline as time passes.
  const tick = useClockTick();

  return useMemo(() => {
    const funneledGsIds = groundStationsFunneledUnderDrone(pairedDrones, nodeStatuses);
    return pairedDrones
      .map((drone) =>
        summarizeAgent(
          drone,
          nodeStatuses[drone.deviceId],
          telemetryByDeviceId[drone.deviceId],
          funneledGsIds.has(drone.deviceId),
        ),
      )
      .sort(
        (a, b) =>
          LIVE_RANK[a.liveness] - LIVE_RANK[b.liveness] ||
          VIDEO_RANK[a.video.state] - VIDEO_RANK[b.video.state] ||
          a.identity.name.localeCompare(b.identity.name),
      );
    // summarizeAgent reads Date.now(); the clock tick is what re-derives it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeStatuses, pairedDrones, telemetryByDeviceId, tick]);
}

export function formatCommandAge(ts: number | null): string {
  if (!ts) return "never";
  const elapsed = Math.max(0, Date.now() - ts);
  const seconds = Math.floor(elapsed / 1000);
  if (seconds < 5) return "now";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
