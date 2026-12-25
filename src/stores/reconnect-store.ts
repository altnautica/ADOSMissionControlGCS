/**
 * @module stores/reconnect-store
 * @description The direct links being dialled again, as the UI sees them. The
 * session supervisor (`lib/fc/session`) writes it.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

/** One drone being re-dialled. */
export interface ReconnectRecord {
  droneId: string;
  droneName: string;
  attempts: number;
}

interface ReconnectStoreState {
  entries: ReadonlyMap<string, ReconnectRecord>;
}

export const useReconnectStore = create<ReconnectStoreState>(() => ({ entries: new Map() }));
