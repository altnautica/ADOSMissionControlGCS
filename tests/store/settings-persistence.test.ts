/**
 * Settings are one stored record written as a whole. A read that failed must
 * never let the defaults replace it, a burst of changes writes it once, and
 * nothing is written while a restore holds the stores back.
 *
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const idb = vi.hoisted(() => ({ store: new Map<string, unknown>(), failReads: 0, writes: 0 }));

vi.mock("idb-keyval", () => ({
  get: async (key: string) => {
    if (idb.failReads > 0) {
      idb.failReads -= 1;
      throw new Error("read failed");
    }
    return idb.store.get(key);
  },
  set: async (key: string, value: unknown) => {
    idb.writes += 1;
    idb.store.set(key, value);
  },
  del: async (key: string) => void idb.store.delete(key),
}));

const KEY = "altcmd:settings";
const record = (state: Record<string, unknown>) => JSON.stringify({ state, version: 61 });
const stored = () => (JSON.parse(idb.store.get(KEY) as string) as { state: Record<string, unknown> }).state;
const settle = () => vi.advanceTimersByTimeAsync(1000);

/** A fresh page load. */
async function load() {
  vi.resetModules();
  const { useSettingsStore } = await import("@/stores/settings-store");
  await settle();
  return useSettingsStore;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("indexedDB", {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  idb.store.clear();
  idb.failReads = 0;
  idb.writes = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("a failed settings read", () => {
  it.each(["/", "/?demo=true"])("leaves the stored record alone (%s)", async (url) => {
    window.history.replaceState(null, "", url);
    const saved = record({ locale: "de", batteryWarningPct: 45 });
    idb.store.set(KEY, saved);
    idb.failReads = 1;

    const settings = await load();
    expect(settings.getState()._readFailed).toBe(true);
    expect(settings.getState()._hasHydrated).toBe(true);

    settings.getState().setUnits("imperial");
    window.dispatchEvent(new Event("pagehide"));
    await settle();
    expect(idb.store.get(KEY)).toBe(saved);
  });

  it("a later good read brings the settings back and saves again", async () => {
    idb.store.set(KEY, record({ locale: "de", batteryWarningPct: 45 }));
    idb.failReads = 1;
    const settings = await load();

    await settings.persist.rehydrate();
    await settle();
    expect(settings.getState()).toMatchObject({ _readFailed: false, locale: "de", batteryWarningPct: 45 });

    settings.getState().setUnits("imperial");
    await settle();
    expect(stored()).toMatchObject({ locale: "de", units: "imperial" });
  });

  it("a stored record that cannot be parsed is kept too", async () => {
    idb.store.set(KEY, "{broken");
    const settings = await load();
    settings.getState().setUnits("imperial");
    await settle();
    expect(settings.getState()._readFailed).toBe(true);
    expect(idb.store.get(KEY)).toBe("{broken");
  });
});

describe("saving settings", () => {
  it("writes a burst of changes once, with the last value", async () => {
    const settings = await load();
    idb.writes = 0;
    for (let step = 1; step <= 20; step++) settings.getState().setAudioVolume(step / 20);
    await settle();
    expect(idb.writes).toBe(1);
    expect(stored().audioVolume).toBe(1);
  });

  it("writes at once when the page goes away", async () => {
    const settings = await load();
    settings.getState().setAudioVolume(0.4);
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(stored().audioVolume).toBe(0.4);
  });

  it("holds a change made during a restore, and saves it when nothing was restored", async () => {
    const settings = await load();
    const gate = await import("@/lib/storage/persistence-gate");
    settings.getState().setAudioVolume(0.1);
    gate.suspendPersistence();
    idb.store.set(KEY, "restored");
    window.dispatchEvent(new Event("pagehide"));
    settings.getState().setAudioVolume(0.2);
    await settle();
    expect(idb.store.get(KEY)).toBe("restored");

    gate.resumePersistence();
    await settle();
    expect(stored().audioVolume).toBe(0.2);
  });
});
