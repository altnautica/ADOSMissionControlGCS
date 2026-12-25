/**
 * @license GPL-3.0-only
 *
 * The navigation feed carries several kinds at up to 20 Hz each. Subscribers
 * hear of them once per animation frame, a direct read sees the newest frame at
 * once, and a comparison of the new state with the previous one still shows
 * every entry that changed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NavScan, NavState } from "@/lib/hud/nav-types";
import { useNavStreamStore, type DroneNavFeed } from "../nav-stream-store";

const DRONE = "d1";
const NAV = { mode: "external_nav" } as NavState;
const scan = (r: number) => ({ frame: "body_frd", angleStartRad: 0, angleIncrementRad: 1, ranges: [r] }) as NavScan;

let heard: { next: DroneNavFeed | undefined; prev: DroneNavFeed | undefined }[] = [];
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"] });
  useNavStreamStore.getState().clear(DRONE);
  heard = [];
  stop = useNavStreamStore.subscribe((next, prev) => {
    heard.push({ next: next.byDrone[DRONE], prev: prev.byDrone[DRONE] });
  });
});

afterEach(() => {
  stop();
  vi.advanceTimersByTime(50);
  vi.useRealTimers();
});

describe("nav stream store", () => {
  it("tells subscribers once for all the frames of one animation frame", () => {
    const store = useNavStreamStore.getState();
    for (let i = 1; i <= 20; i++) store.setScan(DRONE, scan(i), i);
    store.setNav(DRONE, NAV, 21);

    expect(heard).toHaveLength(0);
    expect(useNavStreamStore.getState().byDrone[DRONE].scan?.data.ranges).toEqual([20]);

    vi.advanceTimersByTime(50);
    expect(heard).toHaveLength(1);
    expect(heard[0].prev).toBeUndefined();
    expect(heard[0].next?.scan?.receivedAt).toBe(20);
    expect(heard[0].next?.nav?.data).toBe(NAV);
  });

  it("shows a subscriber which entries changed since it was last told", () => {
    useNavStreamStore.getState().setNav(DRONE, NAV, 1);
    useNavStreamStore.getState().setScan(DRONE, scan(1), 1);
    vi.advanceTimersByTime(50);
    useNavStreamStore.getState().setScan(DRONE, scan(2), 2);
    vi.advanceTimersByTime(50);

    const { next, prev } = heard[1];
    expect(prev?.scan?.receivedAt).toBe(1);
    expect(next?.scan?.receivedAt).toBe(2);
    expect(next?.nav).toBe(prev?.nav);
  });

  it("tells a discrete event at once, with the frames before it, and nothing after", () => {
    useNavStreamStore.getState().setNav(DRONE, NAV, 1);
    useNavStreamStore.getState().pushFollowEvent(
      DRONE,
      { topic: "follow.lost" } as NonNullable<DroneNavFeed["followEvent"]>["data"],
      2,
    );
    expect(heard).toHaveLength(1);
    expect(heard[0].next?.nav?.receivedAt).toBe(1);
    expect(heard[0].next?.followEvent?.receivedAt).toBe(2);
    vi.advanceTimersByTime(50);
    expect(heard).toHaveLength(1);
  });

  it("does not bring a cleared drone back with a frame that was waiting", () => {
    useNavStreamStore.getState().setNav(DRONE, NAV, 1);
    useNavStreamStore.getState().clear(DRONE);
    vi.advanceTimersByTime(50);
    expect(useNavStreamStore.getState().byDrone[DRONE]).toBeUndefined();
  });
});
