/**
 * The Parameters grid's cached list must describe the drone and link it is
 * served for: a slower, superseded download of another drone (or of the same
 * drone before a reconnect) must never land in the cache.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import type { DroneProtocol, ParameterCallback, ParameterValue } from "@/lib/protocol/types";
import {
  PARAM_LIST_CACHE_TTL_MS,
  beginParamDownload,
  commitParamDownload,
  endParamDownload,
  getCachedParamList,
  invalidateParamList,
  getListedNames,
  isParamListStale,
  noteParamsWritten,
  noteTextWritten,
  refreshParamList,
  subscribeParamLists,
} from "@/stores/param-list-cache";

function protocol(): DroneProtocol {
  return {} as DroneProtocol;
}

function list(value: number): ParameterValue[] {
  return [{ name: "WPNAV_SPEED", value, type: 9, index: 0, count: 1 }];
}

beforeEach(() => invalidateParamList());

describe("param list cache", () => {
  it("never serves one drone's list for another drone", () => {
    const a = protocol();
    const b = protocol();
    const gen = beginParamDownload("A", a);
    expect(commitParamDownload("A", a, gen, list(500), 0)).toEqual(list(500));
    expect(getCachedParamList("B", b, 1)).toBeNull();
    expect(getCachedParamList("A", a, 1)?.[0].value).toBe(500);
  });

  it("drops a download superseded by a newer one for the same drone", () => {
    const p = protocol();
    const slow = beginParamDownload("A", p);
    const fast = beginParamDownload("A", p);
    expect(commitParamDownload("A", p, fast, list(700), 0)).toEqual(list(700));
    expect(commitParamDownload("A", p, slow, list(100), 1)).toBeNull();
    expect(getCachedParamList("A", p, 2)?.[0].value).toBe(700);
  });

  it("drops a download that finishes after its drone was forgotten", () => {
    const p = protocol();
    const gen = beginParamDownload("A", p);
    invalidateParamList("A");
    expect(commitParamDownload("A", p, gen, list(100), 0)).toBeNull();
    expect(getCachedParamList("A", p, 1)).toBeNull();
  });

  it("does not serve a list read over a previous link", () => {
    const before = protocol();
    const after = protocol();
    commitParamDownload("A", before, beginParamDownload("A", before), list(100), 0);
    expect(getCachedParamList("A", after, 1)).toBeNull();
    noteParamsWritten(after, new Map([["WPNAV_SPEED", 900]]));
    expect(getCachedParamList("A", before, 2)?.[0].value).toBe(100);
  });

  it("keeps a value written while the list was read, also by a download that joined later", () => {
    const p = protocol();
    const first = beginParamDownload("A", p);
    noteParamsWritten(p, new Map([["WPNAV_SPEED", 750]]));
    const second = beginParamDownload("A", p);
    expect(commitParamDownload("A", p, first, list(500), 0)).toBeNull();
    endParamDownload(p, first);
    expect(commitParamDownload("A", p, second, list(500), 0)?.[0].value).toBe(750);
    endParamDownload(p, second);

    // The next download reads the vehicle as it is then.
    const third = beginParamDownload("A", p);
    expect(commitParamDownload("A", p, third, list(500), 0)?.[0].value).toBe(500);
  });

  it("expires after the TTL", () => {
    const p = protocol();
    commitParamDownload("A", p, beginParamDownload("A", p), list(100), 0);
    expect(getCachedParamList("A", p, PARAM_LIST_CACHE_TTL_MS - 1)).not.toBeNull();
    expect(getCachedParamList("A", p, PARAM_LIST_CACHE_TTL_MS)).toBeNull();
  });

  it("tells what is built on it once per batch, and keeps the names when only values change", () => {
    const p = protocol();
    const many: ParameterValue[] = ["A", "B", "C"].map((name, index) => ({ name, value: 0, type: 9, index, count: 3 }));
    commitParamDownload("A", p, beginParamDownload("A", p), many, 0);
    const names = getListedNames(p);
    const heard = vi.fn();
    const stop = subscribeParamLists(heard);
    noteParamsWritten(p, new Map([["A", 1], ["B", 2], ["C", 3]]));
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(getCachedParamList("A", p, 1)?.map((x) => x.value)).toEqual([1, 2, 3]);
    expect(getListedNames(p)).toBe(names);
  });

  it("is read again after a write that can bring other parameters, and not after another", async () => {
    let found = list(500);
    const p = { getAllParameters: vi.fn(async () => found) } as Partial<DroneProtocol> as DroneProtocol;
    await refreshParamList("A", p);
    noteParamsWritten(p, new Map([["WPNAV_SPEED", 600]]));
    expect(isParamListStale(p)).toBe(false);
    noteParamsWritten(p, new Map([["FENCE_ENABLE", 1]]));
    expect(isParamListStale(p)).toBe(true);
    // The Parameters page does not serve it; what is open keeps what it shows.
    expect(getCachedParamList("A", p)).toBeNull();
    expect(getListedNames(p)?.size).toBe(1);

    found = [...list(600), { name: "FENCE_ALT_MAX", value: 100, type: 9, index: 1, count: 2 }];
    await refreshParamList("A", p);
    expect(isParamListStale(p)).toBe(false);
    expect(getListedNames(p)?.has("FENCE_ALT_MAX")).toBe(true);
  });

  it.each(["BATT3_MONITOR", "CAN_P1_DRIVER", "RELAY2_FUNCTION", "CUST_ROT_EN"])("is read again after %s, which hides the settings beside it", async (name) => {
    const p = protocol();
    commitParamDownload("A", p, beginParamDownload("A", p), list(1), 0);
    noteParamsWritten(p, new Map([["SERVO3_FUNCTION", 4]]));
    expect(isParamListStale(p)).toBe(false);
    noteParamsWritten(p, new Map([[name, 1]]));
    expect(isParamListStale(p)).toBe(true);
  });

  it("takes over what the vehicle reports by itself, such as a calibration's result, in one go", () => {
    vi.useFakeTimers();
    try {
      let report: ParameterCallback = () => undefined;
      const p = { onParameter: (cb: ParameterCallback) => { report = cb; return () => undefined; } } as Partial<DroneProtocol> as DroneProtocol;
      const params: ParameterValue[] = ["COMPASS_OFS_X", "COMPASS_OFS_Y"].map((name, index) => ({ name, value: 0, type: 9, index, count: 2 }));
      const generation = beginParamDownload("A", p);
      commitParamDownload("A", p, generation, params, Date.now());
      endParamDownload(p, generation);
      const told = vi.fn();
      const stop = subscribeParamLists(told);
      report({ name: "COMPASS_OFS_X", value: 41, type: 9, index: 0, count: 2 });
      report({ name: "COMPASS_OFS_Y", value: -7, type: 9, index: 1, count: 2 });
      vi.advanceTimersByTime(300);
      expect(getCachedParamList("A", p)?.map((x) => x.value)).toEqual([41, -7]);
      expect(told).toHaveBeenCalledTimes(1);

      report({ name: "COMPASS_OFS_X", value: 41, type: 9, index: 0, count: 2 });
      vi.advanceTimersByTime(300);
      expect(told).toHaveBeenCalledTimes(1);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays stale when the switch was written while the list was being read", async () => {
    const answer = Promise.withResolvers<ParameterValue[]>();
    const p = { getAllParameters: () => answer.promise } as Partial<DroneProtocol> as DroneProtocol;
    const read = refreshParamList("A", p);
    noteParamsWritten(p, new Map([["FENCE_ENABLE", 1]]));
    answer.resolve(list(500));
    await read;
    expect(isParamListStale(p)).toBe(true);
  });

  it("keeps a text setting that was written, and does not list it among the numbers", () => {
    const p = protocol();
    const text: ParameterValue = { name: "craft_name", value: 0, text: "OLD", type: 9, index: 1, count: 2 };
    commitParamDownload("A", p, beginParamDownload("A", p), [...list(1), text], 0);
    noteTextWritten(p, "craft_name", "NEW");
    expect(getCachedParamList("A", p, 1)?.[1].text).toBe("NEW");
    expect(getListedNames(p)?.has("craft_name")).toBe(false);
  });
});
