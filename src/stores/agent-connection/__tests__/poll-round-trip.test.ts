/**
 * @module agent-connection/poll-round-trip.test
 * @description The round trip shown for a node is its echo's, however long the
 * node takes to gather the status in the same poll, and an unanswered echo
 * leaves no reading.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/stores/agent-connection/apply-full-status", () => ({ applyFullStatus: vi.fn() }));

import type { AgentClient } from "@/lib/agent/client";
import { useAgentConnectionStore } from "@/stores/agent-connection";

afterEach(() => {
  useAgentConnectionStore.getState().stopPolling();
  useAgentConnectionStore.setState({ client: null, nodeDeviceId: null, consecutiveFailures: 0, controlRttMs: null });
  vi.useRealTimers();
});

function startWith(ping: AgentClient["ping"]): void {
  vi.useFakeTimers();
  const client = {
    getFullStatus: () => {
      const { promise, resolve } = Promise.withResolvers<object>();
      setTimeout(() => resolve({}), 1800);
      return promise;
    },
    ping,
  } as unknown as AgentClient;
  useAgentConnectionStore.setState({ client, nodeDeviceId: "node-a", relay: false, controlRttMs: 40 });
  useAgentConnectionStore.getState().startPolling();
}

describe("control-plane round trip", () => {
  it("is the echo's, not the slow status request's", async () => {
    startWith(async () => ({ rttMs: 12, pong: 0 }));
    await vi.advanceTimersByTimeAsync(1900);
    expect(useAgentConnectionStore.getState().controlRttMs).toBe(12);
  });

  it("is unknown after an unanswered echo, while the node still counts as reached", async () => {
    startWith(async () => null);
    await vi.advanceTimersByTimeAsync(1900);
    expect(useAgentConnectionStore.getState().controlRttMs).toBeNull();
    expect(useAgentConnectionStore.getState().consecutiveFailures).toBe(0);
  });
});
