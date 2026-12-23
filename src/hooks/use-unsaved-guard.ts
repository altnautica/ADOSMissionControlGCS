"use client";

import { useEffect, useRef } from "react";
import { useDirtyPanelsStore, type DirtyPanelActions } from "@/stores/dirty-panels-store";

export interface UnsavedGuardOptions extends DirtyPanelActions {
  panelId: string;
  /** Edits not on the vehicle yet; 0 releases the guard. */
  count: number;
}

/**
 * Register a page's unsaved edits, so leaving the page asks Save, Discard or
 * Stay and closing the window warns. `usePanelParams` and `useSettingsParams`
 * already call this; only a page with its own edit state calls it directly.
 */
export function useUnsavedGuard({ panelId, count, saving = false, save, discard }: UnsavedGuardOptions): void {
  const actions = useRef({ save, discard });
  useEffect(() => {
    actions.current = { save, discard };
  });

  useEffect(() => {
    useDirtyPanelsStore.getState().register(panelId, count, {
      saving,
      save: () => actions.current.save(),
      discard: () => actions.current.discard(),
    });
  }, [panelId, count, saving]);

  useEffect(() => () => useDirtyPanelsStore.getState().clear(panelId), [panelId]);

  const dirty = count > 0;
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}
