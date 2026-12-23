/**
 * @module stores/param-safety-store
 * @description What each drone still owes a write: values that only reached
 * its memory and need a flash write, and parameters that need a restart. Kept
 * per drone, so one drone's banner never speaks (or acts) for another.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { isCriticalParam } from "@/lib/protocol/critical-params";
import { sameParamValue } from "@/lib/protocol/param-value-codec";

export interface PendingWrite {
  panel: string;
  paramName: string;
  /** Undefined when the vehicle's value was never read. */
  oldValue: number | undefined;
  newValue: number;
}

export interface DroneParamRecords {
  /** Written to memory and not in flash yet, by parameter name. */
  pendingWrites: ReadonlyMap<string, PendingWrite>;
  /** Written, in effect after a restart. */
  rebootRequired: ReadonlySet<string>;
  /** What those held before the first such write, where that is known: the value the vehicle runs with. */
  inEffect: ReadonlyMap<string, number>;
}

const NO_RECORDS: DroneParamRecords = { pendingWrites: new Map(), rebootRequired: new Set(), inEffect: new Map() };

interface ParamSafetyState {
  records: ReadonlyMap<string, DroneParamRecords>;
  /** Counts saves a vehicle did not take: what decides which settings these are, a profile, may have changed. */
  refusedSaves: number;
  noteSaveRefused: () => void;
  trackWrites: (droneId: string, writes: readonly PendingWrite[]) => void;
  /** `write` says what it changed; a value put back to the one in effect waits for nothing. */
  trackRebootParam: (droneId: string, paramName: string, write?: { before: number | undefined; now: number }) => void;
  /** The drone's flash holds what was written; nothing is pending any more. */
  commitFlash: (droneId: string) => void;
  /** Forget one drone's records: it restarted, or its writes were given up. */
  clearDrone: (droneId: string) => void;
  clear: () => void;
}

/** One drone's records; the same empty ones while it has none. */
export function paramRecordsOf(state: Pick<ParamSafetyState, "records">, droneId: string | null): DroneParamRecords {
  return (droneId !== null && state.records.get(droneId)) || NO_RECORDS;
}

/** Whether a flight-safety parameter is among the writes. */
export function hasCriticalPending({ pendingWrites }: DroneParamRecords): boolean {
  return [...pendingWrites.keys()].some(isCriticalParam);
}

export const useParamSafetyStore = create<ParamSafetyState>((set) => {
  const change = (droneId: string, patch: (records: DroneParamRecords) => Partial<DroneParamRecords>) =>
    set((state) => {
      const records = paramRecordsOf(state, droneId);
      return { records: new Map(state.records).set(droneId, { ...records, ...patch(records) }) };
    });
  return {
    records: new Map(),
    refusedSaves: 0,
    noteSaveRefused: () => set((state) => ({ refusedSaves: state.refusedSaves + 1 })),

    trackWrites: (droneId, writes) =>
      change(droneId, ({ pendingWrites }) => ({
        pendingWrites: new Map([...pendingWrites, ...writes.map((write) => [write.paramName, write] as const)]),
      })),

    trackRebootParam: (droneId, paramName, write) =>
      change(droneId, ({ rebootRequired, inEffect }) => {
        const names = new Set(rebootRequired);
        const held = new Map(inEffect);
        if (!names.has(paramName) && write?.before !== undefined) held.set(paramName, write.before);
        const running = held.get(paramName);
        if (write && running !== undefined && sameParamValue(running, write.now)) {
          names.delete(paramName);
          held.delete(paramName);
        } else {
          names.add(paramName);
        }
        return { rebootRequired: names, inEffect: held };
      }),

    commitFlash: (droneId) => change(droneId, () => ({ pendingWrites: NO_RECORDS.pendingWrites })),

    clearDrone: (droneId) =>
      set((state) => {
        if (!state.records.has(droneId)) return state;
        const records = new Map(state.records);
        records.delete(droneId);
        return { records };
      }),

    clear: () => set({ records: new Map() }),
  };
});
