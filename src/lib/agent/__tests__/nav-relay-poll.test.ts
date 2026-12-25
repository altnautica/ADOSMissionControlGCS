/**
 * @module nav-relay-poll.test
 * @description The follow state of a drone behind a ground station: polled
 * through the relay, faster while a follow runs, backing off while nothing
 * answers, an event told once, and the feed cleared at the end.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  RELAY_FOLLOW_POLL_MS,
  RELAY_IDLE_POLL_MS,
  RELAY_POLL_CEILING_MS,
  connectRelayNavPoll,
} from "@/lib/agent/nav-relay-poll";
import { useNavStreamStore } from "@/stores/nav-stream-store";

const DRONE = "node:relayed";
const REACH = { hostUrl: "http://192.168.1.60:8080", apiKey: "k", peerDeviceId: "relayed" };

const feed = () => useNavStreamStore.getState().byDrone[DRONE];
const status = (phase: string, event: unknown = null) => ({
  follow: { ts_ms: 1, age_ms: 100, data: { active: phase !== "idle", phase, track_id: 4 } },
  follow_event: event,
});

let body: unknown;
let urls: string[];
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  urls = [];
  body = status("idle");
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    if (body === null) throw new Error("no answer");
    return new Response(JSON.stringify(body), { status: 200 });
  });
  stop = connectRelayNavPoll(DRONE, REACH);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("connectRelayNavPoll", () => {
  it("asks the relay for the follow alone, faster while it runs", async () => {
    await vi.advanceTimersByTimeAsync(0);
    expect(urls).toEqual([
      "http://192.168.1.60:8080/api/v1/ground-station/relay-proxy/relayed/api/v1/nav/status?kinds=follow,follow_event",
    ]);
    expect(feed()?.follow?.data.phase).toBe("idle");
    expect(feed()?.transport).toBe("poll");

    body = status("following");
    await vi.advanceTimersByTimeAsync(RELAY_IDLE_POLL_MS);
    expect(urls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(RELAY_FOLLOW_POLL_MS * 4);
    expect(urls).toHaveLength(6);
  });

  it("tells a follow event once however often it is served", async () => {
    body = status("idle", { ts_ms: 50, age_ms: 200, topic: "follow.stopped", data: { reason: "link-loss" } });
    await vi.advanceTimersByTimeAsync(RELAY_IDLE_POLL_MS);
    const event = feed()?.followEvent;
    expect(event?.data).toEqual({ topic: "follow.stopped", reason: "link-loss" });
    await vi.advanceTimersByTimeAsync(RELAY_IDLE_POLL_MS * 3);
    expect(feed()?.followEvent).toBe(event);
  });

  it("backs off while nothing answers, and clears the feed when it ends", async () => {
    await vi.advanceTimersByTimeAsync(0);
    body = null;
    await vi.advanceTimersByTimeAsync(RELAY_POLL_CEILING_MS * 4);
    // 1, 2, 4 s after each other, then every 5 s.
    expect(urls.length).toBeLessThanOrEqual(7);
    expect(feed()?.transport).toBeNull();
    stop();
    expect(feed()).toBeUndefined();
  });
});
