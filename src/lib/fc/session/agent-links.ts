/**
 * @module fc/session/agent-links
 * @description The links to flight controllers behind an ADOS agent this
 * browser reaches itself: the focused agent's, and every LAN-paired node's
 * whose agent reports an FC (`agent-fc-targets`). Each is dialled through
 * `dialAgentFc`; an agent that needs pairing refuses the dial.
 *
 * A session ends when its agent reports the FC gone, or when its node is no
 * longer one of these. An agent that lost the FC of an armed aircraft reports
 * a lost link instead.
 * @license GPL-3.0-only
 */

import { planAgentFcTargets, targetLinkKey, type AgentFcTarget } from "@/lib/agent/agent-fc-targets";
import { dialAgentFc, planDialPaths, type AgentDialPlan } from "@/lib/agent/agent-mavlink-dial";
import { nodeIdForDevice, resolveNodeId } from "@/lib/agent/node-id";
import { isDemoMode } from "@/lib/utils";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { handshake, onChange, type FcLinkKind, type FcLinkWant, type OpenedLink } from "./link";

export function agentLinks(): FcLinkKind {
  /** The id a focused agent with no device identity is attached under. */
  let anon: { agentUrl: string | null; id: string } | null = null;

  function targets(): Map<string, AgentFcTarget> {
    const conn = useAgentConnectionStore.getState();
    if (conn.connected && !conn.nodeDeviceId && anon?.agentUrl !== conn.agentUrl) {
      anon = { agentUrl: conn.agentUrl, id: resolveNodeId(undefined) };
    }
    return planAgentFcTargets({
      focus: {
        connected: conn.connected,
        nodeDeviceId: conn.nodeDeviceId,
        mavlinkUrl: conn.mavlinkUrl,
        agentUrl: conn.agentUrl,
        apiKey: conn.apiKey,
        status: useAgentSystemStore.getState().status,
      },
      focusAnonId: anon?.id ?? "",
      lanNodes: useLocalNodesStore.getState().nodes,
      lanStatuses: useCommandFleetStore.getState().nodeStatuses,
      pageSecure: typeof window !== "undefined" && window.location.protocol === "https:",
    });
  }

  return {
    subscribe(changed) {
      const offs = [
        onChange(
          useAgentConnectionStore,
          (s) => [s.connected, s.nodeDeviceId, s.mavlinkUrl, s.agentUrl, s.apiKey],
          changed,
        ),
        onChange(useAgentSystemStore, (s) => [s.status], changed),
        onChange(useLocalNodesStore, (s) => [s.nodes], changed),
        onChange(useCommandFleetStore, (s) => [s.nodeStatuses], changed),
      ];
      return () => offs.forEach((off) => off());
    },

    links(held) {
      // The demo flies its own simulated aircraft; nothing real to dial.
      if (isDemoMode()) return null;
      const pairKeys = new Map(
        useLocalNodesStore.getState().nodes.map((n) => [nodeIdForDevice(n.deviceId), n.apiKey]),
      );
      return [...targets().values()]
        // A drone focused through a ground station's relay has no path here.
        .filter((t) => held.has(t.droneId) || hasDialPath(t.plan))
        .map((t) => ({
          id: t.droneId,
          key: targetLinkKey(t),
          want: wantOf(t),
          focused: t.focused,
          pairKey: pairKeys.get(t.droneId) ?? null,
          // A node's presence bridge owns its row; only a focused agent with no
          // device identity owns a standalone one. A background session never
          // takes the operator's selection.
          session: { ownsFleetRow: t.ownsFleetRow, autoSelect: t.focused },
          dial: (cancelled) => dial(t, cancelled),
        }));
    },
  };
}

function hasDialPath(plan: AgentDialPlan): boolean {
  const paths = planDialPaths(plan);
  return paths.auth || paths.legacy;
}

function wantOf(target: AgentFcTarget): FcLinkWant {
  if (target.fc === "unknown") return "hold";
  if (target.fc === "active") return hasDialPath(target.plan) ? "dial" : "hold";
  const armed = useNodeRegistryStore.getState().getEntry(target.droneId)?.fc.armedAt !== undefined;
  return armed ? "lose" : "end";
}

async function dial(target: AgentFcTarget, cancelled: () => boolean): Promise<OpenedLink | "refused" | null> {
  const outcome = await dialAgentFc(target.plan, cancelled);
  if (!outcome.transport) {
    if (cancelled()) return null;
    console.warn("[agent-links] All MAVLink connection methods failed");
    return outcome.pairRequired ? "refused" : null;
  }
  if (cancelled()) {
    await outcome.transport.disconnect();
    return null;
  }
  return {
    ...(await handshake(outcome.transport, target.fcVariant)),
    transport: outcome.transport,
    name: useNodeRegistryStore.getState().getEntry(target.droneId)?.presence.name || target.name || "Drone",
    meta: { type: outcome.connType, url: target.plan.mavlinkUrl || undefined },
  };
}
