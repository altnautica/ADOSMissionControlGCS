"use client";

/**
 * @module use-node-agent-reach
 * @description The live reach for one node's agent (`resolveNodeAgentReach`):
 * its own address, else its ground station's radio relay. Follows the pairing
 * records, the base each agent connection came up on and the drone's ground
 * station, and hands back the same object until one of its fields changes, so
 * an effect keyed on it only restarts for a real change.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";

import { nodeIdForDevice } from "@/lib/agent/node-id";
import { resolveNodeAgentReach, type NodeAgentReach } from "@/lib/plugins/node-agent-reach";
import { isDemoMode } from "@/lib/utils";
import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";

/** @param deviceId a bare agent device id. Null in demo mode and with no path. */
export function useNodeAgentReach(deviceId: string | null): NodeAgentReach | null {
  // The three things the resolver reads.
  useLocalNodesStore((s) => s.nodes);
  useLiveBaseStore((s) => s.base);
  useNodeRegistryStore((s) => (deviceId ? s.nodes[nodeIdForDevice(deviceId)]?.presence?.reachedVia : undefined));

  const reach = deviceId && !isDemoMode() ? resolveNodeAgentReach(deviceId) : null;
  const hostUrl = reach?.hostUrl ?? null;
  const apiKey = reach?.apiKey ?? null;
  const peerDeviceId = reach?.peerDeviceId ?? null;
  return useMemo(
    () => (hostUrl !== null && apiKey !== null ? { hostUrl, apiKey, peerDeviceId } : null),
    [hostUrl, apiKey, peerDeviceId],
  );
}
