/**
 * @module fleet/node-load-history
 * @description Recent CPU and memory load per node, for the fleet grid's small
 * charts. A sample is one status report, so a node that stops reporting stops
 * growing its line. In memory only.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

export interface NodeLoadHistory {
  cpu: readonly number[];
  memory: readonly number[];
  /** Report time of the newest sample. */
  at: number;
}

const CAPACITY = 60;

interface NodeLoadHistoryState {
  byDevice: Record<string, NodeLoadHistory>;
  record: (deviceId: string, at: number, cpu: number | null, memory: number | null) => void;
}

const append = (values: readonly number[], value: number | null) =>
  value === null ? values : [...values.slice(1 - CAPACITY), value];

export const useNodeLoadHistoryStore = create<NodeLoadHistoryState>((set, get) => ({
  byDevice: {},
  record: (deviceId, at, cpu, memory) => {
    const prev = get().byDevice[deviceId];
    if (prev && at <= prev.at) return;
    set((s) => ({
      byDevice: {
        ...s.byDevice,
        [deviceId]: { cpu: append(prev?.cpu ?? [], cpu), memory: append(prev?.memory ?? [], memory), at },
      },
    }));
  },
}));
