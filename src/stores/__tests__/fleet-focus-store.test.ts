/**
 * @license GPL-3.0-only
 *
 * A focus lease lives exactly as long as something in this window wants it, and
 * its requests reach the station in the order they were meant.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FocusResult } from "@/lib/api/ground-station/fleet-members";

const api = vi.hoisted(() => ({ focusFleetMember: vi.fn(), releaseFleetFocus: vi.fn() }));
vi.mock("@/lib/api/ground-station/fleet-members", () => api);

import { FOCUS_HOLDER, FOCUS_RENEW_MS, FOCUS_RETRY_MS, FOCUS_TTL_S, useFleetFocusStore } from "../fleet-focus-store";

const ctx = { baseUrl: "http://192.168.4.1:8080", apiKey: "k" };
const DRONE = "drone-0003";

const answer = (deviceId: string, over: Partial<FocusResult> = {}): FocusResult => ({
  device_id: deviceId,
  granted: true,
  tier: "main",
  reason: null,
  released: [],
  ...over,
});
const store = () => useFleetFocusStore.getState();
const settle = () => vi.advanceTimersByTimeAsync(0);
let log: string[];

beforeEach(() => {
  vi.useFakeTimers();
  log = [];
  api.focusFleetMember.mockReset().mockImplementation(async (_ctx: unknown, id: string) => {
    log.push(`focus ${id}`);
    return answer(id);
  });
  api.releaseFleetFocus.mockReset().mockImplementation(async (_ctx: unknown, id: string) => {
    log.push(`release ${id}`);
    return { released: true };
  });
});
afterEach(async () => {
  window.dispatchEvent(new Event("pageshow"));
  for (const id of Object.keys(store().byDevice)) {
    while (store().byDevice[id]) store().unfocus(id);
  }
  await vi.advanceTimersByTimeAsync(FOCUS_RENEW_MS);
  vi.useRealTimers();
});

describe("a focus lease", () => {
  it("is pending, granted, renewed under one holder id, and released", async () => {
    store().focus(DRONE, ctx);
    expect(store().byDevice[DRONE]).toEqual({ granted: null, reason: null });
    await settle();
    expect(store().byDevice[DRONE]).toEqual({ granted: true, reason: null });
    expect(api.focusFleetMember).toHaveBeenLastCalledWith(ctx, DRONE, FOCUS_HOLDER, FOCUS_TTL_S);

    await vi.advanceTimersByTimeAsync(FOCUS_RENEW_MS * 2);
    expect(log).toEqual([`focus ${DRONE}`, `focus ${DRONE}`, `focus ${DRONE}`]);

    store().unfocus(DRONE);
    expect(store().byDevice[DRONE]).toBeUndefined();
    await vi.advanceTimersByTimeAsync(FOCUS_RENEW_MS * 2);
    expect(api.releaseFleetFocus).toHaveBeenCalledWith(ctx, DRONE, FOCUS_HOLDER);
    expect(log.slice(3)).toEqual([`release ${DRONE}`]);
  });

  it("is shared: it ends with the last surface that holds it", async () => {
    store().focus(DRONE, ctx);
    store().focus(DRONE, ctx);
    await settle();
    store().unfocus(DRONE);
    await settle();
    expect(log).toEqual([`focus ${DRONE}`]);
    store().unfocus(DRONE);
    await settle();
    expect(log).toEqual([`focus ${DRONE}`, `release ${DRONE}`]);
  });

  it("releases only after the request it ends was answered", async () => {
    const pending = Promise.withResolvers<FocusResult>();
    api.focusFleetMember.mockImplementationOnce(() => {
      log.push("focus sent");
      return pending.promise;
    });
    store().focus(DRONE, ctx);
    store().unfocus(DRONE);
    await settle();
    expect(log).toEqual(["focus sent"]);
    pending.resolve(answer(DRONE));
    await settle();
    expect(log).toEqual(["focus sent", `release ${DRONE}`]);
    expect(store().byDevice[DRONE]).toBeUndefined();
  });

  it("asks for a drone only once the station let go of the one before", async () => {
    const answered = Promise.withResolvers<FocusResult>();
    const released = Promise.withResolvers<{ released: boolean }>();
    api.focusFleetMember.mockImplementationOnce(() => {
      log.push(`focus ${DRONE}`);
      return answered.promise;
    });
    api.releaseFleetFocus.mockImplementationOnce(() => {
      log.push(`release ${DRONE}`);
      return released.promise;
    });
    store().focus(DRONE, ctx);
    // The operator moves on before the first answer is there.
    store().unfocus(DRONE);
    store().focus("drone-0008", ctx);
    const elsewhere = { ...ctx, baseUrl: "http://192.168.5.1:8080" };
    store().focus("drone-0009", elsewhere);
    await settle();
    expect(log).toEqual([`focus ${DRONE}`, "focus drone-0009"]);
    answered.resolve(answer(DRONE));
    await settle();
    expect(log.slice(2)).toEqual([`release ${DRONE}`]);
    released.resolve({ released: true });
    await settle();
    expect(log.slice(3)).toEqual(["focus drone-0008"]);
    expect(store().byDevice["drone-0008"].granted).toBe(true);
  });

  it("shows the station's reason on the drone that made room", async () => {
    store().focus(DRONE, ctx);
    await settle();
    const reason = "Another drone was focused.";
    api.focusFleetMember.mockImplementation(async (_ctx: unknown, id: string) =>
      id === DRONE ? answer(id, { granted: false, tier: "grid", reason }) : answer(id, { released: [DRONE] }),
    );
    store().focus("drone-0008", ctx);
    await settle();
    expect(store().byDevice["drone-0008"].granted).toBe(true);
    expect(store().byDevice[DRONE]).toEqual({ granted: false, reason });
  });

  it("rides out a lost renewal, and says so once the lease has run out", async () => {
    store().focus(DRONE, ctx);
    await settle();
    api.focusFleetMember.mockRejectedValue(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(FOCUS_RENEW_MS + FOCUS_RETRY_MS);
    expect(store().byDevice[DRONE].granted).toBe(true);
    await vi.advanceTimersByTimeAsync(FOCUS_TTL_S * 1000);
    expect(store().byDevice[DRONE]).toEqual({ granted: false, reason: "The ground station did not answer." });
    api.focusFleetMember.mockImplementation(async (_ctx: unknown, id: string) => answer(id));
    await vi.advanceTimersByTimeAsync(FOCUS_RETRY_MS);
    expect(store().byDevice[DRONE].granted).toBe(true);
  });
});

describe("a page that goes away", () => {
  it("releases on pagehide and takes the lease again when shown", async () => {
    store().focus(DRONE, ctx);
    await settle();
    window.dispatchEvent(new Event("pagehide"));
    // Sent before the event returns: the page may not run again.
    expect(log).toEqual([`focus ${DRONE}`, `release ${DRONE}`]);
    await vi.advanceTimersByTimeAsync(FOCUS_RENEW_MS * 2);
    expect(log).toHaveLength(2);
    window.dispatchEvent(new Event("pageshow"));
    await settle();
    expect(log.at(-1)).toBe(`focus ${DRONE}`);
    expect(store().byDevice[DRONE].granted).toBe(true);
  });

  it("releases when it stays hidden, not on a glance away", async () => {
    store().focus(DRONE, ctx);
    await settle();
    const visibility = vi.spyOn(document, "visibilityState", "get");
    const turn = (state: DocumentVisibilityState) => {
      visibility.mockReturnValue(state);
      document.dispatchEvent(new Event("visibilitychange"));
    };
    turn("hidden");
    await vi.advanceTimersByTimeAsync(2000);
    turn("visible");
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual([`focus ${DRONE}`]);
    turn("hidden");
    await vi.advanceTimersByTimeAsync(5000);
    expect(log.at(-1)).toBe(`release ${DRONE}`);
    turn("visible");
    await settle();
    expect(log.at(-1)).toBe(`focus ${DRONE}`);
    visibility.mockRestore();
  });
});
