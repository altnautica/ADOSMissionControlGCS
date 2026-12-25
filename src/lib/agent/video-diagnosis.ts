/**
 * @module agent/video-diagnosis
 * @description Reads the agent's per-stage video check (`GET /api/diag/video`)
 * and its radio link history (`GET /api/wfb/history`): the typed form of both
 * bodies, which stage stops the video, and why a read gave no answer.
 *
 * The agent samples its own counters twice and reports one verdict per stage.
 * A `stalled` stage moved no data although the one before it did; an `unknown`
 * stage could not be read or proven; a `no_upstream` stage only waits for an
 * earlier one.
 * @license GPL-3.0-only
 */

import type { VideoDiagnostics } from "./agent-api.generated";
import {
  AgentHttpError,
  agentRefusal,
  refusalSentence,
  relayRefusalFrom,
  type RelayRefusal,
} from "./agent-client/transport";

const VERDICTS = ["flowing", "stalled", "no_upstream", "unknown"] as const;
export type StageVerdict = (typeof VERDICTS)[number];

export interface VideoStage {
  /** The agent's stage id, e.g. `camera_to_mediamtx`. */
  name: string;
  /** The agent's own (technical) stage label. */
  label: string;
  verdict: StageVerdict;
  /** What the agent measured, in its own words. */
  metric: string;
  /** Which counter it read. */
  method: string;
  detail: string | null;
}

export interface VideoReport {
  profile: string;
  stages: VideoStage[];
  /** The stage the agent names as the one where video stops. */
  diesAt: string | null;
}

/** One radio sample; a value the agent did not measure is null. */
export interface LinkSample {
  atMs: number;
  rssiDbm: number | null;
  lossPercent: number | null;
}

export type ReadFailure =
  /** Nothing answered. `reason` is the relaying station's explanation. */
  | { kind: "unreachable"; reason: string | null }
  | { kind: "unauthorized"; relay: Extract<RelayRefusal, { kind: "ticket" }>["reason"] | null }
  /** This agent has no such route. */
  | { kind: "unsupported" }
  | { kind: "failed"; reason: string };

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

export function parseVideoReport(body: VideoDiagnostics): VideoReport {
  const stages = body.hops.flatMap((raw): VideoStage[] => {
    const hop = record(raw);
    if (!hop || !str(hop.name)) return [];
    return [
      {
        name: str(hop.name),
        label: str(hop.label) || str(hop.name),
        verdict: VERDICTS.find((v) => v === hop.verdict) ?? "unknown",
        metric: str(hop.metric),
        method: str(hop.method),
        detail: str(hop.detail) || null,
      },
    ];
  });
  return { profile: body.profile, stages, diesAt: str(body.video_dies_at) || null };
}

/** The history body as samples in time order; undated rows are dropped. */
export function parseLinkHistory(body: unknown): LinkSample[] {
  const rows = record(body)?.samples;
  if (!Array.isArray(rows)) throw new Error("Link history has no samples list");
  return rows
    .flatMap((raw): LinkSample[] => {
      const row = record(raw);
      const atMs = Date.parse(str(row?.timestamp));
      if (!row || Number.isNaN(atMs)) return [];
      return [{ atMs, rssiDbm: num(row.rssi_dbm), lossPercent: num(row.loss_percent) }];
    })
    .sort((a, b) => a.atMs - b.atMs);
}

/** The stage one node's report blames: the one the agent names, else the first
 * that does not pass video. Null when every stage does. */
function blamedStage(report: VideoReport): VideoStage | null {
  return (
    report.stages.find((s) => s.name === report.diesAt) ??
    report.stages.find((s) => s.verdict !== "flowing") ??
    null
  );
}

/**
 * The first stage that stops the video along `path` (the drone's report, then
 * its ground station's; null for one that was not read), with the index of the
 * report it is in.
 *
 * A drone cannot always prove its own transmission arrives. When the station
 * after it receives video, that is the proof, so an `unknown` stage is passed
 * over; a `stalled` one never is.
 */
export function firstFailingStage(
  path: readonly (VideoReport | null)[],
): { reportIndex: number; stage: VideoStage } | null {
  for (const [reportIndex, report] of path.entries()) {
    const stage = report ? blamedStage(report) : null;
    if (!stage) continue;
    const provenLater = path.slice(reportIndex + 1).some((r) => r?.stages[0]?.verdict === "flowing");
    if (stage.verdict === "unknown" && provenLater) continue;
    return { reportIndex, stage };
  }
  return null;
}

/** Why a read failed, in the terms an operator acts on. */
export function classifyReadFailure(err: unknown): ReadFailure {
  const relay = relayRefusalFrom(err);
  if (relay?.kind === "ticket") return { kind: "unauthorized", relay: relay.reason };
  if (relay?.kind === "peerApi") return { kind: "unreachable", reason: relay.detail };
  if (err instanceof AgentHttpError) {
    const refusal = agentRefusal(err.body);
    const reason = refusal && refusalSentence(refusal);
    if (err.status === 401 || err.status === 403) return { kind: "unauthorized", relay: null };
    // The ground station answers for a drone it cannot reach over the radio.
    if (refusal?.code === "E_PEER_NOT_LINKED" || [502, 503, 504].includes(err.status)) {
      return { kind: "unreachable", reason };
    }
    if (err.status === 404 || err.status === 501) return { kind: "unsupported" };
    return { kind: "failed", reason: reason ?? `HTTP ${err.status}` };
  }
  // No HTTP answer: `fetch` rejects with a TypeError, a deadline with a timeout.
  if (err instanceof TypeError || (err instanceof Error && ["TimeoutError", "AbortError"].includes(err.name))) {
    return { kind: "unreachable", reason: null };
  }
  return { kind: "failed", reason: err instanceof Error ? err.message : String(err) };
}

/** Samples further apart than this many usual intervals are not joined. */
const GAP_INTERVALS = 3;

/**
 * The samples as chart points, with an empty point inside every silent span.
 * The agent records nothing while the radio receives nothing, so without the
 * break a fade would be drawn as a straight, healthy line.
 */
export function withGaps(samples: readonly LinkSample[]): LinkSample[] {
  const steps = samples.slice(1).map((s, i) => s.atMs - samples[i].atMs);
  const usual = steps.toSorted((a, b) => a - b)[Math.floor((steps.length - 1) / 2)] ?? 0;
  return samples.flatMap((sample, i) => {
    const step = i > 0 ? steps[i - 1] : 0;
    return step > usual * GAP_INTERVALS
      ? [{ atMs: sample.atMs - step / 2, rssiDbm: null, lossPercent: null }, sample]
      : [sample];
  });
}
