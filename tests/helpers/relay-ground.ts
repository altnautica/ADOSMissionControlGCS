/**
 * A paired ground station and the drones its radio reports, for tests of the
 * relayed-enrollment planner.
 *
 * @license GPL-3.0-only
 */

import type { RelayGroundNode } from "@/lib/agent/relayed-peers";
import type { CommandNodeStatus } from "@/stores/command-fleet-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

/** The funneled feed resolves against the ground station's stored base. */
export function storeGroundStation(): void {
  useLocalNodesStore.setState({
    nodes: [
      {
        deviceId: "gs-1",
        name: "Ground",
        hostname: "http://192.168.1.50:8080",
        apiKey: "k",
        profile: "ground-station",
        pairedAt: 0,
      },
    ],
  });
}

export const NOW = 1_700_000_000_000;

export function gsStatus(over: Partial<CommandNodeStatus> = {}): CommandNodeStatus {
  return { deviceId: "gs-1", updatedAt: NOW, ...over };
}

export function ground(over: Partial<RelayGroundNode> = {}): RelayGroundNode {
  return {
    deviceId: "gs-1",
    nodeId: "node:gs-1",
    status: gsStatus(),
    radioUp: true,
    ...over,
  };
}
