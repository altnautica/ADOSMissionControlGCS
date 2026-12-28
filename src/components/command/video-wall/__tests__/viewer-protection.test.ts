/**
 * When the wall holds pictures back, which ones, and when it brings them back.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it } from "vitest";
import { NO_PLAYBACK_STATS, type PlaybackStats } from "@/lib/video/playback-stats";
import {
  combinedDecoder,
  combinedDroppedPct,
  heldBack,
  stepProtection,
  UNPROTECTED,
  type ProtectionState,
} from "../viewer-protection";
import { useWallPlaybackStore } from "../wall-playback-store";

/** One sample a second, from where `state` left off. */
function run(state: ProtectionState, seconds: number, droppedPct: number | null, wanted = 9, floor = 1) {
  let s = state;
  const from = s.sampledAt ?? 0;
  for (let i = 1; i <= seconds; i++) s = stepProtection(s, { now: from + i * 1000, droppedPct, wanted, floor });
  return s;
}

describe("stepProtection", () => {
  it("holds nothing back until frames are lost for ten seconds", () => {
    expect(run(UNPROTECTED, 10, 20).limit).toBeNull();
    expect(run(UNPROTECTED, 11, 20).limit).toBe(8);
    expect(run(UNPROTECTED, 60, 5).limit).toBeNull();
  });

  it("starts the ten seconds over after a good second", () => {
    let s = run(UNPROTECTED, 9, 20);
    s = run(s, 1, 0);
    s = run(s, 9, 20);
    expect(s.limit).toBeNull();
  });

  it("holds back one at a time and never below the floor", () => {
    const s = run(UNPROTECTED, 11, 20);
    expect(run(s, 9, 20).limit).toBe(8);
    expect(run(s, 10, 20).limit).toBe(7);
    expect(run(s, 600, 20, 9, 2).limit).toBe(2);
  });

  it("brings one back after thirty clean seconds, then the next", () => {
    let s = run(UNPROTECTED, 21, 20);
    expect(s.limit).toBe(7);
    s = run(s, 30, 1);
    expect(s.limit).toBe(7);
    s = run(s, 1, 1);
    expect(s.limit).toBe(8);
    s = run(s, 30, 1);
    expect(s.limit).toBeNull();
  });

  it("waits longer each time a returned picture overloads it again", () => {
    let s = run(UNPROTECTED, 11, 20);
    s = run(s, 31, 0);
    expect(s.limit).toBeNull();
    s = run(s, 11, 20);
    expect(s.limit).toBe(8);
    expect(run(s, 45, 0).limit).toBe(8);
    expect(run(s, 61, 0).limit).toBeNull();
  });

  it("forgets the longer wait once a returned picture has held for a minute", () => {
    let s = run(UNPROTECTED, 11, 20);
    s = run(s, 31, 0);
    s = run(s, 11, 20);
    expect(s.cleanMs).toBe(60_000);
    s = run(s, 61, 0);
    s = run(s, 60, 0);
    expect(s.cleanMs).toBe(30_000);
  });

  it("learns nothing from a page that shows fewer pictures than the limit", () => {
    const s = run(run(UNPROTECTED, 11, 20), 120, 0, 3);
    expect(s.limit).toBe(8);
  });

  it("does not count the time between two samples far apart", () => {
    const s = run(UNPROTECTED, 5, 20);
    const later = stepProtection(s, { now: 600_000, droppedPct: 20, wanted: 9, floor: 1 });
    expect(later.limit).toBeNull();
  });
});

describe("the figures it judges", () => {
  const stats = (over: Partial<PlaybackStats>): PlaybackStats => ({ ...NO_PLAYBACK_STATS, ...over });

  it("weighs each picture by its rate and ignores the ones with none", () => {
    expect(combinedDroppedPct([])).toBeNull();
    expect(combinedDroppedPct([stats({}), stats({ droppedPct: null, fps: 30 })])).toBeNull();
    expect(combinedDroppedPct([stats({ droppedPct: 20, fps: 10 }), stats({ droppedPct: 0, fps: 30 })])).toBe(5);
  });

  it("names one decoder kind, both, or none", () => {
    expect(combinedDecoder([stats({})])).toBeNull();
    expect(combinedDecoder([stats({}), stats({ decoder: "hardware" })])).toBe("hardware");
    expect(combinedDecoder([stats({ decoder: "software" }), stats({ decoder: "hardware" })])).toBe("mixed");
  });
});

describe("which pictures wait", () => {
  it("holds back from the end and never the protected ones", () => {
    expect(heldBack(["a", "b", "c", "d"], null, 1)).toEqual([]);
    expect(heldBack(["a", "b", "c", "d"], 3, 1)).toEqual(["d"]);
    expect(heldBack(["a", "b", "c", "d"], 1, 2)).toEqual(["c", "d"]);
  });

  describe("on the wall", () => {
    const store = useWallPlaybackStore;
    beforeEach(() => {
      store.getState().reset();
      store.getState().setPriority(["a", "b", "c", "d"], 0);
      for (const id of ["a", "b", "c", "d"]) store.getState().setWanted(id, true);
      store.setState({ protection: { ...UNPROTECTED, limit: 3 } });
      store.getState().setPriority(["a", "b", "c", "d"], 0);
    });

    it("plays an enlarged tile and holds back the next lowest instead", () => {
      expect([...store.getState().held]).toEqual(["d"]);
      store.getState().setPriority(["d", "a", "b", "c"], 1);
      expect([...store.getState().held]).toEqual(["c"]);
    });

    it("lets a waiting tile play as soon as another leaves the screen", () => {
      store.getState().setWanted("a", false);
      expect(store.getState().held.size).toBe(0);
    });

    it("drops a tile's figures with the tile", () => {
      store.getState().report("a", { ...NO_PLAYBACK_STATS, droppedPct: 50, fps: 15 });
      store.getState().setWanted("a", false);
      store.getState().report("a", { ...NO_PLAYBACK_STATS, droppedPct: 50, fps: 15 });
      expect(store.getState().statsByDevice).toEqual({});
    });
  });
});
