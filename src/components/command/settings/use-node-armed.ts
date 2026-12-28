/**
 * @module command/settings/use-node-armed
 * @description Whether the aircraft behind a node may be armed: the node's own
 * flight controller, or, on a ground station, any drone it carries.
 * @license GPL-3.0-only
 */

import { nodeIdForDevice } from "@/lib/agent/node-id";
import { carriedDrones } from "@/lib/agent/relayed-peers";
import type { FleetMember } from "@/lib/api/ground-station/fleet-members";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";
import { useNodeRegistryStore } from "@/stores/node-registry";

/** `unknown` is a flight controller that has not said it is disarmed. */
export type ArmedBlock = "armed" | "unknown" | null;

/** Why something that needs a disarmed vehicle cannot be done on `nodeId`. */
export function armedBlock(nodeId: string): ArmedBlock {
  const fc = useNodeRegistryStore.getState().getEntry(nodeId)?.fc;
  if (fc?.armState === "armed") return "armed";
  return fc?.managedId != null && fc.armState !== "disarmed" ? "unknown" : null;
}

/** The same for a drone of a ground station's fleet, which the station also
 * hears itself. Armed on either word is armed; a drone with no link or no
 * flight controller has nothing to say. */
export function memberArmedBlock(member: FleetMember): ArmedBlock {
  const heard = armedBlock(nodeIdForDevice(member.device_id));
  if (member.armed === true || heard === "armed") return "armed";
  if (member.armed === false) return null;
  return member.bearer !== "none" && member.system_id !== null ? "unknown" : heard;
}

/** The same for a node and every drone it carries, armed first. */
export function nodeArmed(nodeId: string, nodeDeviceId: string | null): ArmedBlock {
  const status = nodeDeviceId ? useCommandFleetStore.getState().nodeStatuses[nodeDeviceId] : undefined;
  const fleet = nodeDeviceId ? useFleetMembersStore.getState().byGround[nodeDeviceId] : undefined;
  const members = new Map(fleet?.doc.members.map((m) => [m.device_id, m]));
  const blocks = [armedBlock(nodeId)];
  for (const { deviceId } of carriedDrones(status, fleet)) {
    const member = members.get(deviceId);
    blocks.push(member ? memberArmedBlock(member) : armedBlock(nodeIdForDevice(deviceId)));
  }
  return blocks.find((b) => b === "armed") ?? blocks.find((b) => b === "unknown") ?? null;
}

export function useNodeArmed(nodeId: string, nodeDeviceId: string | null): ArmedBlock {
  // The carried drones change with the node's status report and its fleet
  // table, their arm state with that table or the registry; each re-evaluates
  // the judgement.
  useCommandFleetStore((s) => nodeDeviceId !== null && carriedDrones(s.nodeStatuses[nodeDeviceId], undefined).length);
  useFleetMembersStore((s) => (nodeDeviceId ? s.byGround[nodeDeviceId]?.doc.members : undefined));
  return useNodeRegistryStore(() => nodeArmed(nodeId, nodeDeviceId));
}
