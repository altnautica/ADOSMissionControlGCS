/**
 * @module stores/dirty-panels-store
 * @description Which open pages hold edits that are not on the vehicle yet,
 * and the one gate every way of leaving such a page goes through.
 *
 * A page registers its edit count with the callbacks that save or discard
 * them. Anything that would unmount the page (another page, tab, drone or
 * route) calls {@link guardLeave}: with nothing unsaved the move happens at
 * once, otherwise it waits for the operator's answer to Save, Discard or Stay.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

export interface PanelSaveResult {
  /** Every edit reached the vehicle. */
  ok: boolean;
  /** Why not, for the operator. */
  message?: string;
}

export interface DirtyPanelActions {
  save: () => Promise<PanelSaveResult>;
  discard: () => void;
  /** The page is writing its edits: they can neither be dropped nor sent twice. */
  saving?: boolean;
}

export interface DirtyPanel extends DirtyPanelActions {
  count: number;
}

interface DirtyPanelsState {
  panels: ReadonlyMap<string, DirtyPanel>;
  /** The move waiting for the operator's answer. */
  pendingLeave: (() => void) | null;
  saving: boolean;
  /** Why the last save from the dialog did not finish. */
  saveError: string | null;
  /** Record a page's unsaved edits; a count of 0 clears it. */
  register: (panelId: string, count: number, actions: DirtyPanelActions) => void;
  /** Forget a page's edits (it saved, discarded or closed). */
  clear: (panelId: string) => void;
  requestLeave: (proceed: () => void) => void;
  /** Keep the page and its edits. */
  stay: () => void;
  discardAndLeave: () => void;
  /** Save every page, then leave; a save that fails keeps the operator here. */
  saveAndLeave: () => Promise<void>;
}

const IDLE = { pendingLeave: null, saving: false, saveError: null };

/** Whether a page is still writing the edits the question is about. */
export const panelsSaving = ({ panels }: Pick<DirtyPanelsState, "panels">): boolean =>
  [...panels.values()].some((panel) => panel.saving);

export const useDirtyPanelsStore = create<DirtyPanelsState>((set, get) => ({
  panels: new Map(),
  ...IDLE,

  register: (panelId, count, actions) => {
    if (count === 0) {
      get().clear(panelId);
      return;
    }
    set((s) => ({ panels: new Map(s.panels).set(panelId, { count, ...actions }) }));
  },

  clear: (panelId) => {
    if (!get().panels.has(panelId)) return;
    const panels = new Map(get().panels);
    panels.delete(panelId);
    set({ panels });
    // The edits went away under an open question (the drone was lost, or
    // Ctrl+S saved them): nothing is left to ask about.
    const { pendingLeave, saving } = get();
    if (panels.size === 0 && pendingLeave && !saving) {
      set(IDLE);
      pendingLeave();
    }
  },

  requestLeave: (proceed) => {
    if (get().panels.size === 0) proceed();
    else set({ pendingLeave: proceed, saveError: null });
  },

  stay: () => {
    if (!get().saving) set(IDLE);
  },

  discardAndLeave: () => {
    const { panels, pendingLeave, saving } = get();
    if (saving || panelsSaving(get())) return;
    set({ panels: new Map(), ...IDLE });
    for (const panel of panels.values()) panel.discard();
    pendingLeave?.();
  },

  saveAndLeave: async () => {
    if (get().saving || panelsSaving(get())) return;
    set({ saving: true, saveError: null });
    let failed: PanelSaveResult | null = null;
    for (const panel of [...get().panels.values()]) {
      try {
        const result = await panel.save();
        if (!result.ok) failed ??= result;
      } catch (err) {
        failed ??= { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    }
    if (failed) {
      set({ saving: false, saveError: failed.message ?? "" });
      return;
    }
    const { pendingLeave } = get();
    set({ panels: new Map(), ...IDLE });
    pendingLeave?.();
  },
}));

/** Run `proceed` now, or after the operator decides what happens to unsaved edits. */
export function guardLeave(proceed: () => void): void {
  useDirtyPanelsStore.getState().requestLeave(proceed);
}
