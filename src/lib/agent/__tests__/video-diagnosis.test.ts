/**
 * @license GPL-3.0-only
 *
 * Which stage is blamed for a missing picture, why a read gave no answer, and
 * that a silent radio is a break in the history, never a joined line.
 */

import { describe, expect, it } from "vitest";
import { AgentHttpError } from "../agent-client/transport";
import {
  classifyReadFailure,
  firstFailingStage,
  parseLinkHistory,
  parseVideoReport,
  withGaps,
  type StageVerdict,
  type VideoReport,
} from "../video-diagnosis";

function report(verdicts: Record<string, StageVerdict>, diesAt: string | null = null): VideoReport {
  return {
    profile: "drone",
    diesAt,
    stages: Object.entries(verdicts).map(([name, verdict]) => ({
      name,
      label: name,
      verdict,
      metric: "",
      method: "",
      detail: null,
    })),
  };
}

describe("firstFailingStage", () => {
  it("blames the stage the agent names, not a later one that only waits for it", () => {
    const ground = report({ decode: "flowing", fanout: "stalled", served: "no_upstream" }, "fanout");
    expect(firstFailingStage([ground])).toMatchObject({ reportIndex: 0, stage: { name: "fanout" } });
  });

  it("finds the first stage without video when the agent names none it listed", () => {
    expect(firstFailingStage([report({ a: "flowing", b: "unknown", c: "stalled" }, "renamed")])?.stage.name).toBe("b");
  });

  it("blames nothing when every stage passes video", () => {
    expect(firstFailingStage([report({ a: "flowing", b: "flowing" })])).toBeNull();
  });

  it("takes a ground station that receives video as proof of the drone's unproven radio", () => {
    const drone = report({ camera: "flowing", radio: "unknown" }, "radio");
    const ground = report({ decode: "flowing", fanout: "stalled" }, "fanout");
    expect(firstFailingStage([drone, ground])).toMatchObject({ reportIndex: 1, stage: { name: "fanout" } });
    // Without that proof, or without the station's report, the drone's stage is first.
    expect(firstFailingStage([drone, report({ decode: "stalled" })])?.stage.name).toBe("radio");
    expect(firstFailingStage([drone, null])?.stage.name).toBe("radio");
  });

  it("never clears a stage that measured no video", () => {
    const drone = report({ camera: "stalled", radio: "no_upstream" }, "camera");
    expect(firstFailingStage([drone, report({ decode: "flowing" })])?.stage.name).toBe("camera");
  });

  it("looks at the ground station when the drone could not be read", () => {
    expect(firstFailingStage([null, report({ decode: "stalled" })])).toMatchObject({ reportIndex: 1 });
  });
});

describe("parseVideoReport", () => {
  it("reads a verdict it does not know as unproven and drops rows without a name", () => {
    const parsed = parseVideoReport({
      canonical_path: "main",
      profile: "drone",
      role: null,
      window_s: 2,
      video_dies_at: null,
      hops: [{ name: "x", label: "X", verdict: "sideways", metric: "1", method: "m" }, null, {}],
    });
    expect(parsed.stages).toEqual([
      { name: "x", label: "X", verdict: "unknown", metric: "1", method: "m", detail: null },
    ]);
  });
});

describe("classifyReadFailure", () => {
  const http = (status: number, body: unknown = {}) => classifyReadFailure(new AgentHttpError(status, JSON.stringify(body)));

  it("tells a refused key from a refused relay ticket", () => {
    expect(http(401)).toEqual({ kind: "unauthorized", relay: null });
    expect(http(401, { error: "E_RELAY_TICKET", reason: "no_secret" })).toEqual({
      kind: "unauthorized",
      relay: "no_secret",
    });
  });

  it("tells a drone the station cannot reach from an agent without the check", () => {
    const detail = "no response from the linked drone within the bound";
    expect(http(504, { detail })).toEqual({ kind: "unreachable", reason: detail });
    expect(
      http(404, { detail: { error: { code: "E_PEER_NOT_LINKED", message: "not linked" } } }),
    ).toEqual({ kind: "unreachable", reason: "not linked" });
    expect(http(404)).toEqual({ kind: "unsupported" });
  });

  it("reads a failed connection and a deadline as unreachable, and anything else as itself", () => {
    expect(classifyReadFailure(new TypeError("Failed to fetch")).kind).toBe("unreachable");
    expect(classifyReadFailure(new DOMException("late", "TimeoutError")).kind).toBe("unreachable");
    expect(classifyReadFailure(new Error("schema mismatch"))).toEqual({ kind: "failed", reason: "schema mismatch" });
    expect(http(500)).toEqual({ kind: "failed", reason: "HTTP 500" });
  });
});

describe("link history", () => {
  const T0 = Date.parse("2026-01-01T00:00:00Z");
  const at = (s: number, rssi: number | null = -50) => ({
    timestamp: new Date(T0 + s * 1000).toISOString(),
    rssi_dbm: rssi,
    snr_db: 20,
    loss_percent: 1,
    bitrate_kbps: 4000,
  });

  it("keeps an unmeasured value null, drops undated rows and sorts by time", () => {
    const parsed = parseLinkHistory({ samples: [at(2, null), { rssi_dbm: -1 }, at(0)], count: 3 });
    expect(parsed).toEqual([
      { atMs: T0, rssiDbm: -50, lossPercent: 1 },
      { atMs: T0 + 2000, rssiDbm: null, lossPercent: 1 },
    ]);
  });

  it("refuses a body without samples instead of reading it as a silent radio", () => {
    expect(() => parseLinkHistory({})).toThrow();
  });

  it("breaks the line across a silent span and nowhere else", () => {
    const points = withGaps(parseLinkHistory({ samples: [0, 2, 4, 6, 40, 42].map((s) => at(s)) }));
    expect(points.map((p) => [(p.atMs - T0) / 1000, p.rssiDbm])).toEqual([
      [0, -50],
      [2, -50],
      [4, -50],
      [6, -50],
      [23, null],
      [40, -50],
      [42, -50],
    ]);
  });
});
