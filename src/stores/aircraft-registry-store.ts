/**
 * Aircraft registry — per-drone hardware + airworthiness records.
 *
 * A record is found by the flight controller's hardware id, then by the drone
 * id, and is created at the first arm when neither matches. Persisted to
 * IndexedDB under `altcmd:aircraft-registry`.
 *
 * @module stores/aircraft-registry-store
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type { AircraftRecord } from "@/lib/types/operator";
import type { VehicleClass } from "@/lib/protocol/types/enums";
import { createIdbStoreLoader } from "@/lib/idb-store-loader";

const IDB_KEY = "altcmd:aircraft-registry";

/** What the link says about the vehicle that armed. */
export interface FlownVehicle {
  droneId: string;
  droneName: string;
  hardwareUid?: string;
  vehicleClass?: VehicleClass;
}

interface State {
  /** Plain object map keyed by record id (Zustand-friendlier than Map). */
  aircraft: Record<string, AircraftRecord>;
}

interface Actions {
  /** Insert or replace an aircraft record. */
  upsert: (record: AircraftRecord) => void;
  /** Patch a subset of fields. Noop if id missing. */
  update: (id: string, patch: Partial<AircraftRecord>) => void;
  /** Remove an aircraft record. */
  remove: (id: string) => void;
  /** Read an aircraft record. */
  get: (id: string) => AircraftRecord | undefined;
  /**
   * The record of the aircraft being flown, created when it has none. A
   * record found by drone id learns the hardware id, so the next direct
   * connection to that board finds it again.
   */
  resolveForFlight: (vehicle: FlownVehicle) => AircraftRecord;
  /**
   * Say which flight controller an aircraft carries (null: none). A board is
   * in one aircraft, so any other record lets go of it.
   */
  linkHardware: (id: string, hardwareUid: string | null) => void;
  /** Increment usage stats. Called by flight-lifecycle on disarm. */
  recordFlight: (id: string, flightSeconds: number) => void;
  /**
   * Async: read the persisted registry once and merge it into memory (the
   * stored record wins over one seeded before the load finished).
   * Idempotent; concurrent callers share one read.
   */
  ensureLoaded: () => Promise<void>;
  /** Async: write current registry to IndexedDB, after the load completes. */
  persistToIDB: () => Promise<void>;
}

export const useAircraftRegistryStore = create<State & Actions>((set, getState) => ({
  aircraft: {},

  upsert: (record) => {
    set((s) => ({ aircraft: { ...s.aircraft, [record.id]: record } }));
    void getState().persistToIDB();
  },

  update: (id, patch) => {
    set((s) => {
      const existing = s.aircraft[id];
      if (!existing) return s;
      return { aircraft: { ...s.aircraft, [id]: { ...existing, ...patch } } };
    });
    void getState().persistToIDB();
  },

  remove: (id) => {
    set((s) => {
      const next = { ...s.aircraft };
      delete next[id];
      return { aircraft: next };
    });
    void getState().persistToIDB();
  },

  get: (id) => getState().aircraft[id],

  resolveForFlight: ({ droneId, droneName, hardwareUid, vehicleClass }) => {
    const { aircraft } = getState();
    const byHardware =
      hardwareUid === undefined
        ? undefined
        : Object.values(aircraft).find((a) => a.hardwareUids?.includes(hardwareUid));
    if (byHardware) return byHardware;
    const byId = aircraft[droneId];
    if (byId && hardwareUid === undefined) return byId;
    const record: AircraftRecord = byId
      ? { ...byId, hardwareUids: [...(byId.hardwareUids ?? []), ...(hardwareUid ? [hardwareUid] : [])] }
      : {
          id: droneId,
          name: droneName,
          vehicleType: vehicleClass === "unknown" ? undefined : vehicleClass,
          hardwareUids: hardwareUid ? [hardwareUid] : undefined,
          totalFlightHours: 0,
          totalFlights: 0,
        };
    getState().upsert(record);
    return record;
  },

  linkHardware: (id, hardwareUid) => {
    set((s) => ({
      aircraft: Object.fromEntries(
        Object.entries(s.aircraft).map(([key, a]) => {
          if (key === id) return [key, { ...a, hardwareUids: hardwareUid ? [hardwareUid] : [] }];
          if (!hardwareUid || !a.hardwareUids?.includes(hardwareUid)) return [key, a];
          return [key, { ...a, hardwareUids: a.hardwareUids.filter((uid) => uid !== hardwareUid) }];
        }),
      ),
    }));
    void getState().persistToIDB();
  },

  recordFlight: (id, flightSeconds) => {
    set((s) => {
      const existing = s.aircraft[id];
      if (!existing) return s;
      const hours = (existing.totalFlightHours ?? 0) + flightSeconds / 3600;
      const flights = (existing.totalFlights ?? 0) + 1;
      return {
        aircraft: {
          ...s.aircraft,
          [id]: {
            ...existing,
            totalFlightHours: Math.round(hours * 100) / 100,
            totalFlights: flights,
          },
        },
      };
    });
    void getState().persistToIDB();
  },

  ensureLoaded: () => idb.ensureLoaded(),

  persistToIDB: () => idb.persist(() => idbSet(IDB_KEY, getState().aircraft)),
}));

const idb = createIdbStoreLoader("aircraft-registry-store", async () => {
  const stored = (await idbGet(IDB_KEY)) as Record<string, AircraftRecord> | undefined;
  if (stored && typeof stored === "object") {
    useAircraftRegistryStore.setState((s) => {
      // An arm before the read finished may have created a second record for a
      // board a stored one already carries: the stored record is the aircraft.
      const known = new Set(Object.values(stored).flatMap((a) => a.hardwareUids ?? []));
      const early = Object.entries(s.aircraft).filter(([, a]) => !a.hardwareUids?.some((uid) => known.has(uid)));
      return { aircraft: { ...Object.fromEntries(early), ...stored } };
    });
  }
});
