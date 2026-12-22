/**
 * @module stores/ground-station/gnss-store
 * @description The GNSS lane of the ground station the GNSS tab is rendered
 * for: receivers, RTK base and heading. One snapshot, tagged with the agent
 * origin it was read from (`gnssFor`); a load for another origin resets it
 * first and a late answer from any other origin is dropped, so one ground
 * station's base never renders under another's name.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type {
  GnssBase,
  GnssBaseBody,
  GnssStatus,
  GroundStationApi,
} from "@/lib/api/ground-station-api";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import { errorMessage } from "./error-handler";

export interface GnssStoreState {
  gnss: GnssStatus | null;
  /** Agent origin `gnss` was read from; null for the demo seed. */
  gnssFor: string | null;
  error: string | null;
  fetchedAt: number | null;
  applying: boolean;
  load: (api: GroundStationApi) => Promise<void>;
  /** Resolves with the new base, or null on a failure recorded in `error`.
   * Rejects only with `AgentArmedRefusal`, which the caller answers. */
  applyBase: (api: GroundStationApi, body: GnssBaseBody) => Promise<GnssBase | null>;
  clear: () => void;
}

/** How long a fix stays on screen once the station stops answering. Older than
 * this it is dropped, so a dead station never shows a live-looking fix. */
export const GNSS_READING_TTL_MS = 8_000;

const INITIAL = {
  gnss: null,
  gnssFor: null,
  error: null,
  fetchedAt: null,
  applying: false,
} satisfies Partial<GnssStoreState>;

export const useGnssStore = create<GnssStoreState>((set, get) => ({
  ...INITIAL,

  load: async (api) => {
    const target = api.baseUrl;
    if (get().gnssFor !== target) set({ ...INITIAL, gnssFor: target });
    try {
      const gnss = await api.getGnss();
      if (get().gnssFor !== target) return;
      set({ gnss, error: null, fetchedAt: Date.now() });
    } catch (err) {
      const { gnssFor, gnss, fetchedAt } = get();
      if (gnssFor !== target) return;
      const expired = fetchedAt !== null && Date.now() - fetchedAt > GNSS_READING_TTL_MS;
      set({ error: errorMessage(err).message, gnss: expired ? null : gnss });
    }
  },

  applyBase: async (api, body) => {
    const target = api.baseUrl;
    set({ applying: true, error: null });
    try {
      const base = await api.setGnssBase(body);
      if (get().gnssFor !== target) return base;
      const gnss = get().gnss;
      set({ applying: false, gnss: gnss ? { ...gnss, base } : gnss });
      return base;
    } catch (err) {
      const owned = get().gnssFor === target;
      if (owned) set({ applying: false });
      if (err instanceof AgentArmedRefusal) throw err;
      if (owned) set({ error: errorMessage(err).message });
      return null;
    }
  },

  clear: () => set({ ...INITIAL }),
}));
