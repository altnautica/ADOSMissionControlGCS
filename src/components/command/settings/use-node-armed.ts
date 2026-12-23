/**
 * @module command/settings/use-node-armed
 * @description Whether the aircraft behind a node may be armed: the node's own
 * flight controller, or, on a ground station, any drone it carries.
 * @license GPL-3.0-only
 */

import { extractLinkedPeers } from "@/lib/agent/relayed-peers";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry";

/** `unknown` is a flight controller that has not said it is disarmed. */
export type ArmedBlock = "armed" | "unknown" | null;

/** Why something that needs a disarmed vehicle cannot be done on `nodeId`. */
export function armedBlock(nodeId: string): ArmedBlock {
  const fc = useNodeRegistryStore.getState().getEntry(nodeId)?.fc;
  if (fc?.armState === "armed") return "armed";
  return fc?.managedId != null && fc.armState !== "disarmed" ? "unknown" : null;
}

/** The same for a node and every drone it carries, armed first. */
export function nodeArmed(nodeId: string, nodeDeviceId: string | null): ArmedBlock {
  const status = nodeDeviceId ? useCommandFleetStore.getState().nodeStatuses[nodeDeviceId] : undefined;
  const blocks = [nodeId, ...extractLinkedPeers(status).map((peer) => nodeIdForDevice(peer.deviceId))].map(armedBlock);
  return blocks.find((b) => b === "armed") ?? blocks.find((b) => b === "unknown") ?? null;
}

export function useNodeArmed(nodeId: string, nodeDeviceId: string | null): ArmedBlock {
  // The set of carried drones changes with the node's status report, their arm
  // state with the registry; either re-evaluates the judgement.
  useCommandFleetStore((s) => nodeDeviceId !== null && extractLinkedPeers(s.nodeStatuses[nodeDeviceId]).length);
  return useNodeRegistryStore(() => nodeArmed(nodeId, nodeDeviceId));
}
