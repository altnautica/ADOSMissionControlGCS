/**
 * @module stores/node-home-store
 * @description How the operator arranged the node home page, kept per profile:
 * which view fills the small and the large pane, the open panel, the quick
 * values and their order. A profile with nothing stored uses its own default
 * (`components/command/home/profiles`). Local to this browser.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface NodeHomePrefs {
  /** View id in the small pane. */
  small?: string;
  /** View id in the large pane. */
  large?: string;
  /** Open panel id. */
  panel?: string;
  /** Quick value ids, in order. */
  quick?: readonly string[];
  /** Draw the horizon behind the flight display even while a picture is live. */
  horizon?: boolean;
}

interface NodeHomeState {
  byProfile: Record<string, NodeHomePrefs>;
  update: (profile: string, patch: NodeHomePrefs) => void;
}

const EMPTY: NodeHomePrefs = {};

export const useNodeHomeStore = create<NodeHomeState>()(
  persist(
    (set) => ({
      byProfile: {},
      update: (profile, patch) =>
        set((s) => ({
          byProfile: { ...s.byProfile, [profile]: { ...s.byProfile[profile], ...patch } },
        })),
    }),
    {
      name: "altcmd:node-home",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ byProfile: s.byProfile }),
      migrate: (persisted) => persisted as NodeHomeState,
    },
  ),
);

export function useNodeHomePrefs(profile: string): NodeHomePrefs {
  return useNodeHomeStore((s) => s.byProfile[profile] ?? EMPTY);
}
