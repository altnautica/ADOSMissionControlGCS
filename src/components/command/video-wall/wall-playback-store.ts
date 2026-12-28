/**
 * @module video-wall/wall-playback-store
 * @description What the wall plays now: the tiles that want to play, the ones
 * held back to protect this computer, and each picture's figures. Tiles report
 * here and read back only their own entry, so one tile's figures never render
 * another tile.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { PlaybackStats } from "@/lib/video/playback-stats";
import { combinedDroppedPct, heldBack, stepProtection, UNPROTECTED, type ProtectionState } from "./viewer-protection";

interface WallPlaybackState {
  /** Tiles on screen that could play, held back or not. */
  wanted: ReadonlySet<string>;
  /** Wanted tiles that wait because this browser cannot keep up. */
  held: ReadonlySet<string>;
  statsByDevice: Readonly<Record<string, PlaybackStats>>;
  /** Every tile, the most important first. */
  priority: readonly string[];
  /** The leading `priority` entries that are never held back. */
  protectedCount: number;
  protection: ProtectionState;
  setWanted: (deviceId: string, wanted: boolean) => void;
  report: (deviceId: string, stats: PlaybackStats) => void;
  setPriority: (priority: readonly string[], protectedCount: number) => void;
  /** Judge the last second; called once a second while the page is shown. */
  sample: (now: number) => void;
  reset: () => void;
}

type Inputs = Pick<WallPlaybackState, "wanted" | "held" | "priority" | "protectedCount" | "protection">;

/** How many wanted tiles may never be held back: at least one always plays. */
function floorOf({ priority, protectedCount, wanted }: Inputs): number {
  return Math.max(1, priority.slice(0, protectedCount).filter((id) => wanted.has(id)).length);
}

/** The held set for these inputs; the same object while its members are. */
function heldFor(s: Inputs): ReadonlySet<string> {
  const ids = heldBack(
    s.priority.filter((id) => s.wanted.has(id)),
    s.protection.limit,
    floorOf(s),
  );
  return ids.length === s.held.size && ids.every((id) => s.held.has(id)) ? s.held : new Set(ids);
}

const INITIAL = {
  wanted: new Set<string>(),
  held: new Set<string>(),
  statsByDevice: {},
  priority: [],
  protectedCount: 0,
  protection: UNPROTECTED,
};

export const useWallPlaybackStore = create<WallPlaybackState>((set) => ({
  ...INITIAL,
  setWanted: (deviceId, on) =>
    set((s) => {
      if (s.wanted.has(deviceId) === on) return s;
      const wanted = new Set(s.wanted);
      if (on) wanted.add(deviceId);
      else wanted.delete(deviceId);
      const statsByDevice = { ...s.statsByDevice };
      delete statsByDevice[deviceId];
      return { wanted, statsByDevice, held: heldFor({ ...s, wanted }) };
    }),
  report: (deviceId, stats) =>
    set((s) => (s.wanted.has(deviceId) ? { statsByDevice: { ...s.statsByDevice, [deviceId]: stats } } : s)),
  setPriority: (priority, protectedCount) =>
    set((s) => ({ priority, protectedCount, held: heldFor({ ...s, priority, protectedCount }) })),
  sample: (now) =>
    set((s) => {
      const playing = Object.entries(s.statsByDevice).flatMap(([id, stats]) => (s.held.has(id) ? [] : [stats]));
      const protection = stepProtection(s.protection, {
        now,
        droppedPct: combinedDroppedPct(playing),
        wanted: s.wanted.size,
        floor: floorOf(s),
      });
      return { protection, held: heldFor({ ...s, protection }) };
    }),
  reset: () => set(INITIAL),
}));
