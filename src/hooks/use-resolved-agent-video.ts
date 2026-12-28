"use client";

/**
 * @module use-resolved-agent-video
 * @description The agent video source every video surface dials, resolved in
 * one place.
 *
 * The singleton video store is filled by the LAN status poll or a cloud
 * heartbeat. A drone reached through another node (linked to a paired ground
 * station over the radio) has neither, so that store stays empty even though
 * the ground station already decodes the drone's downlink into its own media
 * server and publishes the playable URL on the drone's fleet-status row. The
 * singleton wins when it knows anything; otherwise the funnelled row fills in
 * both the URL and the reported state.
 *
 * A drone in a ground station's fleet plays from that station alone: the
 * station serves each drone's streams under names of their own (`fleet`), and
 * what the drone's agent advertises through the relay names paths only the
 * drone itself serves. A drone paired directly keeps its own feed.
 *
 * The reported state feeds the connection gates in
 * {@link useSingletonAgentVideo}: a surface that resolved a funnelled feed
 * must hand the same resolved state to the retry and stall gates, or a
 * failed first attempt is never retried.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useVideoStore } from "@/stores/video-store";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useFleetMember } from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { resolveAgentVideoUrl } from "@/lib/agent/video-url";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { stationStreams, type FleetStreams } from "@/lib/video/fleet-whep-url";

/** A drone's streams at the ground station that carries it. */
export interface FleetVideoSource extends FleetStreams {
  deviceId: string;
  ctx: RequestContext;
}

export interface ResolvedAgentVideo {
  /** URL to dial: the singleton agent URL, else the funnelled one. */
  whepUrl: string | null;
  /** The funnelled URL alone. */
  funneledWhepUrl: string | null;
  /** Whether the feed reaches this node through a ground station, so a surface
   *  can name a relayed producer. Holds while the URL is briefly absent. */
  relayed: boolean;
  /** The agent's reported video state for the resolved source. */
  videoState: string;
  /** Set for a drone whose ground station streams it. */
  fleet: FleetVideoSource | null;
}

function useFleetVideoSource(deviceId: string | null): FleetVideoSource | null {
  const paired = useLocalNodesStore((s) => s.nodes.some((n) => n.deviceId === deviceId));
  const row = useFleetMember(paired ? null : deviceId);
  const streams = row && stationStreams(row.ctx, row.member);
  const ctx = streams ? row.ctx : null;
  const grid = streams?.grid ?? null;
  const main = streams?.main ?? null;
  // The row changes with every poll; the source only with where it plays from.
  return useMemo(() => (deviceId && ctx ? { deviceId, ctx, grid, main } : null), [deviceId, ctx, grid, main]);
}

/**
 * @param nodeId the node (its node id or device id) whose fleet row may carry
 *   the feed; null or undefined disables both fallbacks.
 */
export function useResolvedAgentVideo(
  nodeId: string | null | undefined,
): ResolvedAgentVideo {
  const deviceId = deviceIdFromNodeId(nodeId) ?? nodeId ?? null;
  const fleet = useFleetVideoSource(deviceId);
  const singletonWhepUrl = useVideoStore((s) => s.agentWhepUrl);
  const singletonVideoState = useVideoStore((s) => s.agentVideoState);
  const nodeStatus = useCommandFleetStore((s) =>
    deviceId ? s.nodeStatuses[deviceId] : undefined,
  );
  const funneledWhepUrl = resolveAgentVideoUrl(nodeStatus);
  const singletonKnows = Boolean(singletonVideoState) && singletonVideoState !== "unknown";
  const videoState = singletonKnows
    ? singletonVideoState
    : (nodeStatus?.videoState ?? singletonVideoState);
  // A node whose own agent answers that video is not running is not dialled
  // through the relay instead: one such poll would swap a live session's URL.
  const relayed =
    singletonWhepUrl === null &&
    (!singletonKnows || (singletonVideoState === "running" && funneledWhepUrl !== null));
  if (fleet) {
    const whepUrl = fleet.grid ?? fleet.main;
    return { whepUrl, funneledWhepUrl: whepUrl, relayed: true, videoState: whepUrl ? "running" : "stopped", fleet };
  }
  return {
    whepUrl: singletonWhepUrl ?? (relayed ? funneledWhepUrl : null),
    funneledWhepUrl,
    relayed,
    videoState,
    fleet,
  };
}
