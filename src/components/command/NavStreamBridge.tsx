"use client";

/**
 * @module NavStreamBridge
 * @description Always-mounted opener for the selected drone's navigation feed
 * (`WS /api/v1/nav/stream` plus the 1 Hz `map/live` occupancy poll). Resolves
 * the drone's LAN host and pairing key local-first, like the detection bridge,
 * so the HUD, minimap, radar and Map tab read live follow / nav / pose / scan /
 * map state on any tab. A drone reached only through its ground station's radio
 * relay, which carries single requests and no socket, is polled for its follow
 * state and events instead (`nav-relay-poll`). Renders null; inert in demo (the
 * demo generator feeds the store) and with neither path.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useMemo } from "react";

import { connectNavStream } from "@/lib/agent/nav-stream";
import { connectRelayNavPoll } from "@/lib/agent/nav-relay-poll";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { resolveLanAgentUrl, resolvePairedApiKey } from "@/lib/agent/resolve-agent";
import { useNodeAgentReach } from "@/hooks/use-node-agent-reach";
import { useDroneManager } from "@/stores/drone-manager";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

export function NavStreamBridge() {
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  // Reconnect when a node's host/key appears or changes.
  const nodes = useLocalNodesStore((s) => s.nodes);

  const deviceId = selectedDroneId ? deviceIdFromNodeId(selectedDroneId) : null;
  const direct = useMemo(() => {
    const agentUrl = deviceId ? resolveLanAgentUrl(deviceId) : null;
    return deviceId && agentUrl ? { agentUrl, apiKey: resolvePairedApiKey(deviceId) } : null;
    // `nodes` is the reactive trigger for the resolvers, which read the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId, nodes]);
  const reach = useNodeAgentReach(deviceId);

  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  const relay = agentUrl === null && reach?.peerDeviceId ? reach : null;

  useEffect(() => {
    if (!selectedDroneId) return;
    if (agentUrl) {
      const conn = connectNavStream({ droneId: selectedDroneId, agentUrl, apiKey });
      return () => conn.close();
    }
    if (relay) return connectRelayNavPoll(selectedDroneId, relay);
  }, [selectedDroneId, agentUrl, apiKey, relay]);

  return null;
}
