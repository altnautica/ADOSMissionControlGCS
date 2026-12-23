"use client";

import { useDroneManager } from "@/stores/drone-manager";
import { paramRecordsOf, useParamSafetyStore, type DroneParamRecords } from "@/stores/param-safety-store";

/** What the selected drone, or `droneId`, still owes its parameter writes: a flash write, a restart. */
export function useParamRecords(droneId?: string | null): DroneParamRecords {
  const selected = useDroneManager((s) => s.selectedDroneId);
  return useParamSafetyStore((s) => paramRecordsOf(s, droneId === undefined ? selected : droneId));
}
