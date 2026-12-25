/**
 * @license GPL-3.0-only
 *
 * Each ground station is polled in its own loop: one that answers late, or not
 * at all, never holds back or ages out the aircraft another one hears.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import type { SwarmNeighborsSnapshot } from "@/lib/agent/swarm-neighbors-client";

const h = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/lib/agent/swarm-neighbors-client", async (original) => ({
  ...(await original<object>()),
  fetchSwarmNeighbors: h.fetch,
}));

import { parseSwarmNeighbors } from "@/lib/agent/swarm-neighbors-client";
import { SwarmBeaconBridge } from "../SwarmBeaconBridge";
import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";
import { useSwarmBeaconStore } from "@/stores/swarm-beacon-store";

const FAST = "http://192.168.1.60:8080";
const SLOW = "http://192.168.1.61:8080";
const TAILNET = "https://gs-fast.example.ts.net";

/** A station's answer, hearing `slot`, received now. */
function hears(slot: number): SwarmNeighborsSnapshot {
  const snapshot = parseSwarmNeighbors(
    { fleet_id: 1, slot: 0, neighbors: [{ slot, device_id: `d-${slot}`, age_ms: 50 }], slots: [] },
    Date.now(),
  );
  if (!snapshot) throw new Error("fixture did not parse");
  return snapshot;
}

function after<T>(ms: number, value: () => T): Promise<T> {
  const { promise, resolve } = Promise.withResolvers<T>();
  setTimeout(() => resolve(value()), ms);
  return promise;
}
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const slots = () => Object.keys(useSwarmBeaconStore.getState().bySlot).map(Number);
const callsTo = (host: string) => h.fetch.mock.calls.filter(([to]) => to === host).length;
const station = (deviceId: string, hostname: string, tailnetUrl?: string) =>
  ({ deviceId, name: deviceId, hostname, tailnetUrl, apiKey: "k", profile: "ground-station", pairedAt: 0 }) as never;

beforeEach(() => {
  vi.useFakeTimers();
  h.fetch.mockReset();
  useLocalNodesStore.setState({ nodes: [station("gs-fast", FAST), station("gs-slow", SLOW)] });
});
afterEach(() => {
  cleanup();
  useLocalNodesStore.setState({ nodes: [] });
  useLiveBaseStore.setState({ base: {} });
  vi.useRealTimers();
});

describe("SwarmBeaconBridge", () => {
  it("shows one station's aircraft while another is still answering", async () => {
    h.fetch.mockImplementation((host: string) =>
      host === FAST ? after(20, () => hears(1)) : after(4_000, () => null),
    );
    render(<SwarmBeaconBridge />);
    await advance(100);
    expect(slots()).toEqual([1]);

    // Through several of the slow station's timeouts the rows never age out.
    for (let i = 0; i < 24; i++) {
      await advance(500);
      expect(slots()).toEqual([1]);
    }
    expect(callsTo(FAST)).toBeGreaterThan(15);
    expect(callsTo(SLOW)).toBeLessThan(5);
  });

  it("evicts the rows of a station that went silent, though another answers", async () => {
    let silent = false;
    h.fetch.mockImplementation(async (host: string) =>
      host === FAST ? hears(1) : silent ? null : hears(2),
    );
    render(<SwarmBeaconBridge />);
    await advance(600);
    expect(slots()).toEqual([1, 2]);
    silent = true;
    await advance(4_000);
    expect(slots()).toEqual([1]);
  });

  it("polls a station at the address this page reaches it at", async () => {
    useLocalNodesStore.setState({ nodes: [station("gs-fast", FAST, TAILNET)] });
    useLiveBaseStore.setState({ base: { "gs-fast": TAILNET } });
    h.fetch.mockResolvedValue(null);
    render(<SwarmBeaconBridge />);
    await advance(100);
    expect(callsTo(TAILNET)).toBe(1);
    expect(callsTo(FAST)).toBe(0);
  });

  it("empties the board when the last ground station is unpaired", async () => {
    h.fetch.mockImplementation(async () => hears(1));
    render(<SwarmBeaconBridge />);
    await advance(100);
    expect(slots()).toEqual([1]);
    useLocalNodesStore.setState({ nodes: [] });
    await advance(600);
    expect(slots()).toEqual([]);
  });
});
