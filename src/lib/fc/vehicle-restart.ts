/**
 * @module fc/vehicle-restart
 * @description What a restart of the flight controller settles: values that
 * only reached its memory are gone and the ones that waited for a restart are
 * in effect, so its records are dropped. A MAVLink vehicle shows a restart by
 * its boot clock going back, or by answering on a new session after the reboot
 * that was sent. An MSP board reports no boot clock, so there the accepted
 * command counts.
 * @license GPL-3.0-only
 */

import { droneSelection } from "@/stores/drone-selection";
import { useParamSafetyStore } from "@/stores/param-safety-store";
import { markParamListStale } from "@/stores/param-list-cache";
import type { CommandResult, DroneProtocol } from "@/lib/protocol/types";

/** More than reordered frames can turn the boot clock back. */
const REWIND_MS = 1000;
/** A session that opens later than this after a reboot says nothing about it. */
const RESTART_WINDOW_MS = 120_000;

/** Kept per drone across its sessions: a USB link drops with the reboot. */
const lastBootMs = new Map<string, number>();
const rebootSentAt = new Map<string, number>();

/** The drone this protocol belongs to; null when it is not (or no longer) connected. */
export function managedDroneId(protocol: object): string | null {
  for (const [id, drone] of droneSelection().drones) if (drone.protocol === protocol) return id;
  return null;
}

/** Remember that `name`, written over this protocol, takes effect after a restart. */
export function noteRestartNeeded(protocol: object, name: string): void {
  const droneId = managedDroneId(protocol);
  if (droneId !== null) useParamSafetyStore.getState().trackRebootParam(droneId, name);
}

function vehicleRestarted(droneId: string): void {
  rebootSentAt.delete(droneId);
  lastBootMs.delete(droneId);
  useParamSafetyStore.getState().clearDrone(droneId);
  // What was switched on or off took effect, and its parameters came or went.
  const protocol = droneSelection().drones.get(droneId)?.protocol;
  if (protocol) markParamListStale(protocol);
}

/** Reboot the flight controller. Sending it from here is what lets its records clear afterwards. */
export async function rebootVehicle(protocol: DroneProtocol): Promise<CommandResult> {
  // Asked before sending: the link may be gone by the time the answer is in.
  const droneId = managedDroneId(protocol);
  const onMsp = Boolean(protocol.facets.msp || protocol.facets.inav);
  // The next session can open while the answer is still awaited.
  if (droneId !== null && !onMsp) rebootSentAt.set(droneId, Date.now());
  const result = await protocol.reboot();
  if (droneId === null) return result;
  if (!result.success) rebootSentAt.delete(droneId);
  else if (onMsp) vehicleRestarted(droneId);
  return result;
}

/** Watch a session that just opened for restarts of its vehicle; returns the unsubscribe. */
export function watchVehicleRestarts(droneId: string, protocol: DroneProtocol): () => void {
  const sentAt = rebootSentAt.get(droneId);
  if (sentAt !== undefined && Date.now() - sentAt < RESTART_WINDOW_MS) vehicleRestarted(droneId);
  return protocol.onSystemTime?.(({ timeBootMs }) => {
    const last = lastBootMs.get(droneId);
    if (last !== undefined && timeBootMs < last - REWIND_MS) vehicleRestarted(droneId);
    lastBootMs.set(droneId, timeBootMs);
  }) ?? (() => {});
}
