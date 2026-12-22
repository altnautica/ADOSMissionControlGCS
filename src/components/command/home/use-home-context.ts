"use client";

/**
 * @module home/use-home-context
 * @description What a node has, worked out once for every module's `when`.
 * @license GPL-3.0-only
 */

import { surfaceNodeDeviceId, type SurfaceContext } from "@/components/dashboard/node-detail/surface-types";
import { agentEffProfile } from "@/lib/nodes/node-profile";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useNodeDirectAgent } from "../settings/use-node-direct-agent";
import type { HomeContext } from "./types";

export function useHomeContext(ctx: SurfaceContext): HomeContext {
  const nodeDeviceId = surfaceNodeDeviceId(ctx);
  // The agent stores hold one connection. Their readings are this node's only
  // while that connection is its own; on another node's page they are not.
  const attached = useNodeDirectAgent(nodeDeviceId) !== null;
  const answered = useAgentConnectionStore((s) => s.connected);
  const hasStatus = useAgentSystemStore((s) => s.status !== null);
  const companionKnown =
    ctx.agentDeviceId !== null || ctx.relayReach !== null || ctx.drone.agentIdentityKnown === true;
  const profile = companionKnown ? agentEffProfile(ctx.drone.profile) : "flight-controller";
  const flies = profile === "drone" || profile === "flight-controller";
  return {
    ctx,
    nodeDeviceId,
    profile,
    companionKnown,
    attached,
    agent: attached && (answered || hasStatus),
    // A drone keeps its instruments while its controller is silent: they say
    // so themselves. Any other node gets them once a controller is linked.
    fc: flies || ctx.isConnected,
    ground: profile === "ground-station",
    rig: profile === "visor",
  };
}
