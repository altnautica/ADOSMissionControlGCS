/**
 * @module command/settings/pending-restart-store
 * @description What each node still has to restart before the settings saved
 * from here take effect. Kept outside the pages, so it survives moving between
 * them, and cleared by the restart or by the operator.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { ConfigSchema } from "@/lib/agent/config-schema";

export interface PendingRestart {
  /** Services that read a saved value only at start. A setting can name one for
   * each kind of node, so not all of them exist on this one. */
  units: readonly string[];
  /** A saved value no single service reads: the node itself has to restart. */
  node: boolean;
  /** The node restarts its own radio once the vehicle is disarmed. */
  radio: boolean;
}

interface PendingRestartState {
  byNode: Readonly<Record<string, PendingRestart>>;
  note: (nodeDeviceId: string, schema: ConfigSchema | null, keys: readonly string[], radioRestarts: boolean) => void;
  /** Take one restarted service off the list. */
  restarted: (nodeDeviceId: string, unit: string) => void;
  clear: (nodeDeviceId: string) => void;
}

const NONE: PendingRestart = { units: [], node: false, radio: false };

export const usePendingRestartStore = create<PendingRestartState>((set) => ({
  byNode: {},
  note: (nodeDeviceId, schema, keys, radioRestarts) => {
    const marks = keys.map((key) => schema?.get(key)?.restart ?? null).filter((units) => units !== null);
    // The node restarts the radio itself for a fleet address, so its services
    // are not the operator's to restart.
    const units = radioRestarts ? [] : marks.flat();
    const node = !radioRestarts && marks.some((m) => m.length === 0);
    if (units.length === 0 && !node && !radioRestarts) return;
    set(({ byNode }) => {
      const held = byNode[nodeDeviceId] ?? NONE;
      return {
        byNode: {
          ...byNode,
          [nodeDeviceId]: {
            units: [...new Set([...held.units, ...units])],
            node: held.node || node,
            radio: held.radio || radioRestarts,
          },
        },
      };
    });
  },
  restarted: (nodeDeviceId, unit) =>
    set(({ byNode }) => {
      const held = byNode[nodeDeviceId];
      if (!held) return {};
      const units = held.units.filter((u) => u !== unit);
      return { byNode: { ...byNode, [nodeDeviceId]: { ...held, units } } };
    }),
  clear: (nodeDeviceId) =>
    set(({ byNode }) => {
      const next = { ...byNode };
      delete next[nodeDeviceId];
      return { byNode: next };
    }),
}));
