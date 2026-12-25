/**
 * @license GPL-3.0-only
 *
 * The camera legs of a node: each carries the agent's liveness, and the list
 * is held through a short stretch of polls that report video as not running,
 * so the selected camera is not reset by one radio fade.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyFullStatus } from "@/stores/agent-connection/apply-full-status";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import type { LanStatusFull } from "@/lib/agent/types";

const AGENT = "http://192.168.1.50:8080";
const LEGS = [
  { id: "main", role: "eo", codec: "h264", whepUrl: "/whep?camera=main", live: true },
  { id: "ir", role: "ir", codec: "h264", whepUrl: "/whep?camera=ir", live: false },
];

function poll(video: object, deviceId = "dev-legs") {
  const body = { version: "1", uptime_seconds: 1, board: {}, health: {}, fc_connected: false, profile: "drone", video };
  applyFullStatus(body as unknown as LanStatusFull, AGENT, deviceId);
}
const legs = (deviceId = "dev-legs") =>
  (useAgentCapabilitiesStore.getState().byDevice[deviceId]?.videoStreams ?? []).map((s) => [s.id, s.live]);

beforeEach(() => {
  vi.useFakeTimers();
  useAgentCapabilitiesStore.setState({ byDevice: {}, videoStreams: [] });
});
afterEach(() => vi.useRealTimers());

describe("camera legs from the status poll", () => {
  it("carry the agent's liveness, a dead leg included", () => {
    poll({ state: "running", whep_url: "/whep", streams: LEGS });
    expect(legs()).toEqual([["main", true], ["ir", false]]);
  });

  it("are held while video is briefly not running, then dropped", () => {
    poll({ state: "running", whep_url: "/whep", streams: LEGS });
    vi.advanceTimersByTime(3_000);
    poll({ state: "stopped", whep_url: null });
    expect(legs()).toHaveLength(2);
    vi.advanceTimersByTime(6_000);
    poll({ state: "stopped", whep_url: null });
    expect(legs()).toEqual([]);
  });

  it("are dropped at once by running video with no legs", () => {
    poll({ state: "running", whep_url: "/whep", streams: LEGS });
    poll({ state: "running", whep_url: "/whep" });
    expect(legs()).toEqual([]);
  });

  it("are never held for another node", () => {
    poll({ state: "running", whep_url: "/whep", streams: LEGS });
    poll({ state: "stopped", whep_url: null }, "dev-other");
    expect(legs("dev-other")).toEqual([]);
  });
});
