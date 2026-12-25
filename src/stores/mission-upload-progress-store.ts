/**
 * @module mission-upload-progress-store
 * @description How far the running mission upload has got. Kept out of the
 * mission store, which writes the whole plan to browser storage on every
 * change: the vehicle takes items many times a second.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

export interface MissionUploadProgress {
  sent: number;
  total: number;
}

interface MissionUploadProgressState {
  /** Items the vehicle has taken during the running upload, out of the total;
   *  null before the first upload starts. */
  progress: MissionUploadProgress | null;
  setProgress: (progress: MissionUploadProgress | null) => void;
}

export const useMissionUploadProgressStore = create<MissionUploadProgressState>((set) => ({
  progress: null,
  setProgress: (progress) => set({ progress }),
}));
