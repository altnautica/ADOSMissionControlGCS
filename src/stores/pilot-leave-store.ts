/**
 * @module stores/pilot-leave-store
 * @description The question asked before the selection leaves a drone that
 * would act on the loss of this station. It is the app's own dialog, not the
 * browser's: a native one stops the page, and with it the stick frames and
 * heartbeats that keep the drone from acting on exactly that loss.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

export interface PilotLeave {
  /** The drone being left. */
  droneId: string;
  /** What leaving ends in, in the operator's words. */
  text: string;
  /** Make the switch. False when it no longer applies and nothing was changed. */
  proceed: () => boolean;
}

interface PilotLeaveState {
  pending: PilotLeave | null;
  /** Ask, unless this drone's question is already open: that one is what the operator is reading. */
  ask: (leave: PilotLeave) => void;
  /** Answer yes. False when the switch no longer applied. */
  confirm: () => boolean;
  cancel: () => void;
}

export const usePilotLeaveStore = create<PilotLeaveState>((set, get) => ({
  pending: null,
  ask: (leave) => {
    if (get().pending?.droneId !== leave.droneId) set({ pending: leave });
  },
  confirm: () => {
    const { pending } = get();
    set({ pending: null });
    return pending?.proceed() ?? false;
  },
  cancel: () => set({ pending: null }),
}));
