/**
 * @module video-wall/wall-nodes
 * @description Which nodes the wall shows and what its filters count, read once
 * a second. Only what decides membership, order and counts is here; everything
 * a tile shows it reads itself.
 * @license GPL-3.0-only
 */

import { shallow } from "zustand/shallow";
import { groundStationsFunneledUnderDrone, summarizeAgent } from "@/hooks/use-command-agent-fleet";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { agentEffProfile } from "@/lib/nodes/node-profile";
import type { CommandAgentLiveness } from "@/lib/nodes/presence";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { memberOf, useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { memberPlayable, videoSource } from "../agent-feed-tile-format";
import type { OrderedNode } from "./wall-layout";

export interface WallNode extends OrderedNode {
  liveness: CommandAgentLiveness;
  video: boolean;
  fc: boolean;
  gpu: boolean;
  /** A ground station whose picture already shows under its drone. */
  feedFunneled: boolean;
}

/** Each filter is also a counter: its number is how many tiles it shows. */
export type WallFilter = "all" | "live" | "stale" | "offline" | "video" | "fc" | "gpu";

export const WALL_FILTERS: Record<WallFilter, (node: WallNode) => boolean> = {
  all: () => true,
  live: (node) => node.liveness === "live",
  stale: (node) => node.liveness === "stale",
  offline: (node) => node.liveness === "offline",
  video: (node) => node.video,
  fc: (node) => node.fc,
  gpu: (node) => node.gpu,
};

/** The wall's nodes, judged now. A ground station that lists a fleet has no
 * tile: its picture is its drones' pictures. */
export function readWallNodes(fleetNodes: readonly FleetNodeEntry[]): WallNode[] {
  const { nodeStatuses, telemetryByDeviceId } = useCommandFleetStore.getState();
  const { byGround } = useFleetMembersStore.getState();
  const funneled = groundStationsFunneledUnderDrone(fleetNodes, nodeStatuses);
  const now = Date.now();
  return fleetNodes.flatMap((node): WallNode[] => {
    const { deviceId } = node;
    if (byGround[deviceId]?.doc.members.length) return [];
    const feedFunneled = funneled.has(deviceId);
    const agent = summarizeAgent(node, nodeStatuses[deviceId], telemetryByDeviceId[deviceId], feedFunneled);
    const ref = memberOf(deviceId);
    const playable = memberPlayable(ref, ref ? byGround[ref.groundDeviceId] : undefined, now);
    return [
      {
        deviceId,
        name: node.name,
        slot: ref?.member.slot ?? null,
        liveness: agent.liveness,
        video: videoSource(agent, node.isRelayed === true, playable) !== null,
        fc: agent.system.fcReachable,
        gpu: agentEffProfile(agent.profile) === "workstation",
        feedFunneled,
      },
    ];
  });
}

export const sameWallNodes = (a: readonly WallNode[], b: readonly WallNode[]): boolean =>
  a.length === b.length && a.every((node, i) => shallow(node, b[i]));
