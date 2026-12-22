"use client";

/**
 * @module fc/visuals/use-vehicle
 * @description What the connected flight controller flies, for the drawings.
 * @license GPL-3.0-only
 */

import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";

export function useVehicle(): { firmware: string | null; vehicleClass: string | null } {
  const info = useDroneManager(selectSelectedProtocol)?.getVehicleInfo();
  return { firmware: info?.firmwareType ?? null, vehicleClass: info?.vehicleClass ?? null };
}
