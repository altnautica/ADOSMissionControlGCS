/**
 * Everything a finished flight's record says about its telemetry: stats,
 * events, phases, mission adherence, fence breaches and wind. It reads the
 * stored frames itself and imports no store, so it runs in a Web Worker and
 * landing an hour-long flight does not freeze the page.
 *
 * @module flight-lifecycle/analyze
 * @license GPL-3.0-only
 */

import { analyzeFlight, type AnalyzeResult } from "../flight-analysis/analyzer";
import { detectPhases } from "../flight-analysis/phase-detector";
import { computeAdherence } from "../flight-analysis/mission-adherence";
import { detectGeofenceBreaches } from "../flight-analysis/geofence-forensics";
import { estimateWind } from "../flight-analysis/wind-estimator";
import { readChunks, writeChunks } from "../telemetry-recorder/chunks";
import type { TelemetryFrame } from "../telemetry-recorder/types";
import type { FlightPhase, GeofenceBreach, GeofenceSnapshot, MissionAdherence, WindEstimate } from "../types";
import { computeFlightStats, type FlightStats } from "./stats";

/** One stored recording holding part of a flight. */
export interface FlightSegment {
  recordingId: string;
  startTime: number;
  chunkCount: number;
}

export interface FlightAnalysisRequest {
  segments: FlightSegment[];
  /** The flight's span, wall clock. Offsets come out relative to `fromMs`. */
  fromMs: number;
  toMs: number;
  /** Store the flight's frames as a recording with this id. */
  saveAs?: string;
  missionWaypoints?: { lat: number; lon: number; alt: number }[];
  geofence?: GeofenceSnapshot;
}

export interface FlightAnalysis extends AnalyzeResult {
  frameCount: number;
  /** Offset of the last frame. */
  lastOffsetMs: number;
  channels: string[];
  /** Chunks stored under `saveAs`; absent when nothing was saved. */
  savedChunks?: number;
  /** Why the frames could not be stored under `saveAs`. */
  saveError?: string;
  stats: Omit<FlightStats, "track">;
  phases: FlightPhase[];
  adherence?: MissionAdherence;
  geofenceBreaches?: GeofenceBreach[];
  windEstimate?: WindEstimate;
}

async function flightFrames({ segments, fromMs, toMs }: FlightAnalysisRequest): Promise<TelemetryFrame[]> {
  const out: TelemetryFrame[] = [];
  for (const segment of segments) {
    const shift = segment.startTime - fromMs;
    const span = toMs - fromMs;
    for (const f of await readChunks(segment.recordingId, segment.chunkCount)) {
      const offsetMs = f.offsetMs + shift;
      if (offsetMs >= 0 && offsetMs <= span) out.push(shift === 0 ? f : { ...f, offsetMs });
    }
  }
  return out;
}

export async function analyzeStoredFlight(request: FlightAnalysisRequest): Promise<FlightAnalysis> {
  const frames = await flightFrames(request);
  const flown = frames.length > 0;

  let savedChunks: number | undefined;
  let saveError: string | undefined;
  if (request.saveAs !== undefined && flown) {
    try {
      savedChunks = await writeChunks(request.saveAs, frames);
    } catch (err) {
      saveError = err instanceof Error ? err.message : String(err);
    }
  }

  // Adherence and fence forensics walk every position fix of the flight, not
  // the decimated display path, so nothing late in a long flight or shorter
  // than a sample interval is missed.
  const { track, ...stats } = computeFlightStats(frames);
  const channels = new Set<string>();
  for (const f of frames) channels.add(f.channel);
  return {
    frameCount: frames.length,
    lastOffsetMs: flown ? frames[frames.length - 1].offsetMs : 0,
    channels: Array.from(channels),
    savedChunks,
    saveError,
    stats,
    ...(flown ? analyzeFlight(frames) : { events: [], flags: [], health: {} }),
    phases: flown ? detectPhases(frames) : [],
    adherence:
      request.missionWaypoints && track.length >= 2
        ? (computeAdherence(track, request.missionWaypoints) ?? undefined)
        : undefined,
    geofenceBreaches:
      request.geofence && track.length >= 2 ? detectGeofenceBreaches(track, request.geofence, stats.maxAlt) : undefined,
    // The autopilot's own estimate, or ground track minus airspeed.
    windEstimate: flown ? estimateWind(frames) : undefined,
  };
}

/** Reply from the analysis worker. */
export type FlightAnalysisResponse = { type: "done"; analysis: FlightAnalysis } | { type: "error"; error: string };

/** Run {@link analyzeStoredFlight} in a Web Worker, or inline where workers do not exist. */
export function analyzeStoredFlightOffThread(request: FlightAnalysisRequest): Promise<FlightAnalysis> {
  if (typeof Worker === "undefined") return analyzeStoredFlight(request);
  const { promise, resolve, reject } = Promise.withResolvers<FlightAnalysis>();
  const worker = new Worker(new URL("./analyze-worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<FlightAnalysisResponse>) => {
    worker.terminate();
    if (e.data.type === "done") resolve(e.data.analysis);
    else reject(new Error(e.data.error));
  };
  worker.onerror = (e) => {
    worker.terminate();
    reject(new Error(e.message || "Flight analysis worker crashed"));
  };
  worker.postMessage(request);
  return promise;
}
