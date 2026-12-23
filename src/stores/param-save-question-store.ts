/**
 * @module stores/param-save-question-store
 * @description A question a save waits for: what it will do beyond changing
 * the values, or which values are outside their documented range. The code
 * that saves asks it, so no way of saving (the button, the shortcut, the
 * unsaved-changes dialog, a file) goes round it.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

/** A value outside its documented range, as text in the units it is shown in. */
export interface OutOfRangeValue {
  name: string;
  label: string;
  value: string;
  min: string;
  max: string;
}

export type SaveQuestion =
  | { kind: "message"; message: string }
  | { kind: "range"; values: readonly OutOfRangeValue[] };

interface SaveQuestionState {
  /** The question on screen; null when none is asked. */
  question: SaveQuestion | null;
  resolve: ((save: boolean) => void) | null;
  /** Resolves true when the operator chose to save. */
  ask: (message: string) => Promise<boolean>;
  /** Resolves true when the operator chose to save them anyway, and at once when there are none. */
  askOutOfRange: (values: readonly OutOfRangeValue[]) => Promise<boolean>;
  /** Close the question; without one on screen it does nothing. */
  answer: (save: boolean) => void;
}

export const useSaveQuestionStore = create<SaveQuestionState>((set, get) => {
  const show = (question: SaveQuestion) => {
    get().answer(false);
    const { promise, resolve } = Promise.withResolvers<boolean>();
    set({ question, resolve });
    return promise;
  };
  return {
    question: null,
    resolve: null,
    ask: (message) => show({ kind: "message", message }),
    askOutOfRange: (values) => (values.length === 0 ? Promise.resolve(true) : show({ kind: "range", values })),
    answer: (save) => {
      const { resolve } = get();
      if (!resolve) return;
      set({ question: null, resolve: null });
      resolve(save);
    },
  };
});
