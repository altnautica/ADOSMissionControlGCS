/**
 * @module stores/param-save-question-store
 * @description A question a save waits for: what it will do beyond changing
 * the values. The code that saves asks it, so no way of saving (the button,
 * the shortcut, the unsaved-changes dialog) goes round it.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

interface SaveQuestionState {
  /** The question on screen; null when none is asked. */
  message: string | null;
  resolve: ((save: boolean) => void) | null;
  /** Resolves true when the operator chose to save. */
  ask: (message: string) => Promise<boolean>;
  /** Close the question; without one on screen it does nothing. */
  answer: (save: boolean) => void;
}

export const useSaveQuestionStore = create<SaveQuestionState>((set, get) => ({
  message: null,
  resolve: null,
  ask: (message) => {
    get().answer(false);
    const { promise, resolve } = Promise.withResolvers<boolean>();
    set({ message, resolve });
    return promise;
  },
  answer: (save) => {
    const { resolve } = get();
    if (!resolve) return;
    set({ message: null, resolve: null });
    resolve(save);
  },
}));
