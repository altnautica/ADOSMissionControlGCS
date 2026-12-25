/**
 * @module lib/swarm/swarm-members
 * @description Who is in the swarm, for a command that goes to all of it.
 *
 * Every slot the fleet issued and every slot heard on the radio is a member,
 * paired here or not: a stop that skipped a drone this browser cannot reach
 * would hide the one drone the operator has to know about.
 *
 * @license GPL-3.0-only
 */

import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import type { SwarmBeaconRow, SwarmFleetSlot } from "@/stores/swarm-beacon-store";

export interface SwarmMember {
  /** Unique in one command: the slot, or the device id of a drone whose slot
   * is not known. */
  key: string;
  slot: number | null;
  deviceId: string | null;
  /** Null when no paired node holds the slot. */
  node: FleetNodeEntry | null;
}

/** Every slot issued or heard, ascending. */
export function swarmMembers(
  registered: readonly SwarmFleetSlot[],
  beacons: readonly SwarmBeaconRow[],
  nodes: readonly FleetNodeEntry[],
): SwarmMember[] {
  const byDevice = new Map(nodes.map((node) => [node.deviceId, node]));
  const deviceBySlot = new Map<number, string | null>();
  for (const { slot, deviceId } of [...registered, ...beacons]) {
    deviceBySlot.set(slot, deviceBySlot.get(slot) ?? deviceId);
  }
  return [...deviceBySlot]
    .sort(([a], [b]) => a - b)
    .map(([slot, deviceId]) => ({
      key: `slot-${slot}`,
      slot,
      deviceId,
      node: deviceId === null ? null : (byDevice.get(deviceId) ?? null),
    }));
}

/** Every paired drone with an agent: who a stop goes to while no ground
 * station has said which drones hold a slot. */
export function unslottedMembers(nodes: readonly FleetNodeEntry[]): SwarmMember[] {
  return nodes
    .filter((node) => node.profile === "drone" && !node.isDirectFc)
    .map((node) => ({ key: node.deviceId, slot: null, deviceId: node.deviceId, node }));
}

/** Whether the drone a cockpit flies holds a slot. */
export function isSwarmMember(members: readonly SwarmMember[], droneId: string): boolean {
  const deviceId = deviceIdFromNodeId(droneId) ?? droneId;
  return members.some((member) => member.deviceId === deviceId);
}
