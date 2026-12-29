/**
 * @module mock/agent/focused-vehicle
 * @description The vehicle behind the node the demo agent stands in for: its
 * flight controller's firmware and its live telemetry, so every answer of the
 * demo agent describes the aircraft on screen.
 * @license GPL-3.0-only
 */

import { DEMO_DRONES, firmwareMeta } from "@/mock/drones";
import { useDroneManager } from "@/stores/drone-manager";
import { resolveNodeId, useNodeRegistryStore, type NodeFc } from "@/stores/node-registry";
import { mockConfigDeviceId } from "./config";

/** The flight controller's firmware family (`ardupilot`, `px4`, `betaflight`,
 * `inav`); null for a node that flies nothing. */
export function demoFcFirmware(deviceId: string | null): string | null {
  const drone = DEMO_DRONES.find((d) => d.id === deviceId);
  return drone ? firmwareMeta(drone.firmware).fcFirmware : null;
}

/** {@link demoFcFirmware} of the focused node. */
export const focusedFcFirmware = (): string | null => demoFcFirmware(mockConfigDeviceId());

/** The focused vehicle's version number, as its flight controller reports it. */
export function focusedFcVersion(): string | null {
  const id = mockConfigDeviceId();
  const protocol = id ? useDroneManager.getState().drones.get(resolveNodeId(id))?.protocol : undefined;
  return protocol?.getVehicleInfo()?.firmwareVersionString.match(/\d+\.\d+(\.\d+)?/)?.[0] ?? null;
}

/** The live telemetry of a demo drone; undefined before it has any. */
export const demoFc = (deviceId: string | null): Partial<NodeFc> | undefined =>
  deviceId ? useNodeRegistryStore.getState().getEntry(resolveNodeId(deviceId))?.fc : undefined;
