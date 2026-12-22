/**
 * @module fc/workbench/nav-store
 * @description Where the configuration tab should go next, asked for by
 * anything outside it, and which of its sections are folded.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { FcSectionId } from "@/components/fc/pages";

interface FcNavState {
  /** Page the configuration tab opens as soon as it can. */
  pendingPage: string | null;
  /** Field to bring into view once its page shows it. */
  focus: { page: string; param: string } | null;
  /** Ask for a page, and optionally one field on it. */
  open: (page: string, param?: string) => void;
  takePending: () => void;
  clearFocus: () => void;
  collapsed: Partial<Record<FcSectionId, true>>;
  toggleSection: (section: FcSectionId) => void;
}

export const useFcNavStore = create<FcNavState>()(
  persist(
    (set) => ({
      pendingPage: null,
      focus: null,
      open: (page, param) => set({ pendingPage: page, focus: param ? { page, param } : null }),
      takePending: () => set({ pendingPage: null }),
      clearFocus: () => set({ focus: null }),
      collapsed: {},
      toggleSection: (section) =>
        set((s) => {
          const { [section]: folded, ...rest } = s.collapsed;
          return { collapsed: folded ? rest : { ...rest, [section]: true } };
        }),
    }),
    {
      name: "altcmd:fc-nav",
      version: 1,
      storage: createJSONStorage(() => window.localStorage),
      partialize: (s) => ({ collapsed: s.collapsed }),
    },
  ),
);
