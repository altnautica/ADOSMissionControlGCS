"use client";

/**
 * @module hooks/use-video-diagnosis
 * @description The nodes a drone's picture passes through and what each one's
 * agent says about it: the node itself (direct, or over its ground station's
 * relay) and, for a relayed drone, the ground station that receives its video.
 * Reads once per run; the operator asks for the next one.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";

import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { AgentClient } from "@/lib/agent/client";
import { deviceIdFromNodeId, nodeIdForDevice } from "@/lib/agent/node-id";
import { extractLinkedPeers } from "@/lib/agent/relayed-peers";
import { resolveLocalAgentForDrone } from "@/lib/agent/resolve-agent";
import {
  classifyReadFailure,
  type LinkSample,
  type ReadFailure,
  type VideoReport,
} from "@/lib/agent/video-diagnosis";
import { relayProxyBaseUrl, resolveRelayReach } from "@/lib/nodes/relay-reach";
import type { FleetDrone } from "@/lib/types/drone";
import { isDemoMode } from "@/lib/utils";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { slotRowFor, useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { nodeRowEqual, useFleetDrones, type NodeRow } from "@/stores/node-registry/use-fleet-drones";

/** The longest window the agent serves. */
const HISTORY_SECONDS = 300;

export type AgentRead<T> =
  | { state: "loading" }
  /** Mission Control has no address or key for this node. */
  | { state: "noReach" }
  | { state: "failed"; failure: ReadFailure }
  | { state: "ready"; value: T };

export interface DiagnosedNode {
  name: string;
  video: AgentRead<VideoReport>;
}

export interface VideoDiagnosis {
  node: DiagnosedNode & {
    /** Its picture comes through a ground station's radio. */
    relayed: boolean;
  };
  /** The station that receives a relayed drone's video. */
  ground: DiagnosedNode | null;
  /** That station is receiving another drone's video now. */
  groundServesOther: boolean;
  history: AgentRead<LinkSample[]>;
  /** The history describes the video coming down (measured by a ground
   * station), not the control link going up (measured by a drone). */
  historyIsDownlink: boolean;
  running: boolean;
  runAgain: () => void;
}

const LOADING = { state: "loading" } as const;
const NO_REACH = { state: "noReach" } as const;

const readVideo = (client: AgentClient) => client.getVideoDiagnostics();
const readHistory = (client: AgentClient) => client.getLinkHistory(HISTORY_SECONDS);

/** One read per client and run. `read` must be a stable function. */
function useAgentRead<T>(
  client: AgentClient | null,
  read: (client: AgentClient) => Promise<T>,
  run: number,
): AgentRead<T> {
  const [answer, setAnswer] = useState<{ client: AgentClient; run: number; read: AgentRead<T> } | null>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    const settle = (result: AgentRead<T>) => {
      if (current) setAnswer({ client, run, read: result });
    };
    read(client).then(
      (value) => settle({ state: "ready", value }),
      (err: unknown) => settle({ state: "failed", failure: classifyReadFailure(err) }),
    );
    return () => {
      current = false;
    };
  }, [client, read, run]);
  if (!client) return NO_REACH;
  return answer?.client === client && answer.run === run ? answer.read : LOADING;
}

function useNodeRow(nodeId: string | null): NodeRow | undefined {
  const select = useCallback((drones: FleetDrone[]) => drones.find((d) => d.id === nodeId), [nodeId]);
  return useFleetDrones<NodeRow | undefined>(select, nodeRowEqual);
}

/** Whether the station receives this drone's video: a drone of its fleet with a
 * stream of its own always; else its slot table says which one it serves, and
 * without one only a sole peer can be meant. */
function useGroundServes(groundDeviceId: string | null, deviceId: string): boolean {
  const ownStream = useFleetMembersStore((s) =>
    groundDeviceId !== null &&
    s.byGround[groundDeviceId]?.doc.members.some((m) => m.device_id === deviceId && m.video.grid_path !== null) === true,
  );
  const byGround = useFleetSlotsStore((s) => s.byGround);
  const peers = useCommandFleetStore((s) =>
    groundDeviceId ? extractLinkedPeers(s.nodeStatuses[groundDeviceId]).length : 0,
  );
  if (!groundDeviceId) return false;
  if (ownStream) return true;
  return byGround[groundDeviceId]
    ? slotRowFor(byGround, groundDeviceId, deviceId)?.shown === true
    : peers <= 1;
}

/** @param deviceId The agent device id of the node whose picture is missing. */
export function useVideoDiagnosis(deviceId: string): VideoDiagnosis {
  const [run, setRun] = useState(0);
  const row = useNodeRow(nodeIdForDevice(deviceId));
  const reachedVia = row?.directDeviceId ? null : (row?.reachedVia ?? null);
  // The demo's one simulated agent stands in for the node on screen only.
  const groundDeviceId = isDemoMode() ? null : deviceIdFromNodeId(reachedVia);
  const groundRow = useNodeRow(reachedVia);
  const groundServes = useGroundServes(groundDeviceId, deviceId);

  const attached = useNodeDirectAgent(deviceId)?.client ?? null;
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const relay = useMemo(
    () => {
      const reach = isDemoMode()
        ? null
        : resolveRelayReach({ agentDeviceId: null, reachedVia, droneDeviceId: deviceId });
      return reach && new AgentClient(relayProxyBaseUrl(reach), reach.apiKey, { relay: true });
    },
    // `resolveRelayReach` reads the ground station's address from this list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reachedVia, deviceId, localNodes],
  );
  const groundClient = useMemo(
    () => {
      const agent = groundDeviceId && groundServes ? resolveLocalAgentForDrone(groundDeviceId) : null;
      return agent && new AgentClient(agent.agentUrl, agent.apiKey);
    },
    // `resolveLocalAgentForDrone` reads this list too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groundDeviceId, groundServes, localNodes],
  );

  const client = attached ?? relay;
  const nodeVideo = useAgentRead(client, readVideo, run);
  const groundVideo = useAgentRead(groundClient, readVideo, run);
  const history = useAgentRead(groundClient ?? client, readHistory, run);

  return {
    node: { name: row?.name ?? deviceId, video: nodeVideo, relayed: reachedVia !== null },
    ground:
      groundDeviceId && groundServes
        ? { name: groundRow?.name ?? groundDeviceId, video: groundVideo }
        : null,
    groundServesOther: groundDeviceId !== null && !groundServes,
    history,
    historyIsDownlink: groundClient !== null || row?.profile === "ground-station",
    running: [nodeVideo, groundVideo, history].some((r) => r.state === "loading"),
    runAgain: useCallback(() => setRun((n) => n + 1), []),
  };
}
