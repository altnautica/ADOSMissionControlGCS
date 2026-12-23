/**
 * Finish a flight record: gather the recordings that hold the flight, analyze
 * them and fill the record in. Used at disarm, and at the next start for a
 * flight whose page closed in the air.
 *
 * @module flight-lifecycle/finalize
 * @license GPL-3.0-only
 */

import { aircraftIdOf } from "@/lib/aircraft-id";
import { haversineDistance } from "@/lib/geo/distance";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useHistoryStore } from "@/stores/history-store";
import { computeSunMoon } from "../environment/sun-moon";
import {
  activeRecordingFor,
  deleteRecording,
  flushRecordingFor,
  indexRecording,
  listRecordings,
  reportRecordingStorageFailure,
  stopRecordingFor,
  type TelemetryRecording,
} from "../telemetry-recorder";
import type { FlightRecord } from "../types";
import { analyzeStoredFlightOffThread, type FlightAnalysis, type FlightAnalysisRequest } from "./analyze";
import { addLandingPlace, addTakeoffPlace, addWeather, type GeoPoint } from "./enrichment";

/** Landing this far from takeoff is a different place, worth its own name. */
const OTHER_PLACE_M = 5000;

/** A recording that holds part of a flight. */
export interface RecordingSegment {
  recordingId: string;
  /** Started for this flight; false for one that was already running. */
  own: boolean;
}

export interface FinishedFlight {
  recordId: string;
  droneId: string;
  droneName?: string;
  startTime: number;
  endTime: number;
  segments: RecordingSegment[];
  status: Extract<FlightRecord["status"], "completed" | "aborted">;
}

/**
 * The stored entry of each segment. The segment still being captured is
 * stopped when it is the flight's own, and only flushed when it is not. That
 * happens before the first await, so a re-arm right after starts fresh.
 */
async function storedSegments(droneId: string, segments: RecordingSegment[]): Promise<TelemetryRecording[]> {
  const activeId = activeRecordingFor(droneId)?.recordingId;
  const live = segments.find((s) => s.recordingId === activeId);
  const liveEntry = live && (live.own ? stopRecordingFor(droneId) : flushRecordingFor(droneId));
  const entry = await liveEntry;
  const index = segments.length > (live ? 1 : 0) ? await listRecordings() : [];
  return segments.flatMap((s) => {
    const found = s === live ? entry : index.find((r) => r.id === s.recordingId);
    return found ? [found] : [];
  });
}

/** Offset from the flight's start at which storage filled and capture stopped. */
function truncationOf(entries: TelemetryRecording[], startTime: number, endTime: number): number | undefined {
  for (const r of entries) {
    if (r.truncatedAtMs === undefined) continue;
    const cut = r.startTime + r.truncatedAtMs;
    if (cut < endTime) return Math.max(0, cut - startTime);
  }
  return undefined;
}

interface GatheredFlight {
  /** Absent when no recording was found or its analysis failed. */
  analysis?: FlightAnalysis;
  recordingId?: string;
  truncatedAtMs?: number;
}

async function gatherFlight(flight: FinishedFlight, draft: FlightRecord | undefined): Promise<GatheredFlight> {
  const { droneId, segments, startTime, endTime } = flight;
  const entries = await storedSegments(droneId, segments);
  if (entries.length === 0) return {};
  const truncatedAtMs = truncationOf(entries, startTime, endTime);

  // One recording started for this flight is the flight. Anything else (a
  // longer recording, or several after a reconnect) is cut and joined into one.
  const whole = segments.length === 1 && segments[0].own;
  const saveAs = whole ? undefined : `rec-${startTime}-${Math.random().toString(36).slice(2, 8)}`;
  const request: FlightAnalysisRequest = {
    segments: entries.map((r) => ({ recordingId: r.id, startTime: r.startTime, chunkCount: r.chunkCount ?? 1 })),
    fromMs: whole ? entries[0].startTime : startTime,
    toMs: whole ? Number.MAX_SAFE_INTEGER : endTime,
    saveAs,
    missionWaypoints: draft?.missionWaypoints,
    geofence: draft?.geofenceSnapshot,
  };
  let analysis: FlightAnalysis;
  try {
    analysis = await analyzeStoredFlightOffThread(request);
  } catch (err) {
    console.warn("[flight-lifecycle] analyzing the flight's telemetry failed", err);
    return whole && entries[0].frameCount > 0 ? { recordingId: entries[0].id, truncatedAtMs } : {};
  }
  if (whole) return { analysis, truncatedAtMs, recordingId: entries[0].id };
  if (analysis.saveError !== undefined) reportRecordingStorageFailure(new Error(analysis.saveError));
  if (saveAs === undefined || analysis.savedChunks === undefined) return { analysis, truncatedAtMs };

  try {
    await indexRecording({
      id: saveAs,
      name: `Recording ${new Date(startTime).toLocaleString()}`,
      startTime,
      endTime: startTime + analysis.lastOffsetMs,
      durationMs: analysis.lastOffsetMs,
      frameCount: analysis.frameCount,
      channels: analysis.channels,
      droneId,
      droneName: flight.droneName,
      chunkCount: analysis.savedChunks,
      ...(truncatedAtMs !== undefined ? { truncatedAtMs } : {}),
    });
    // The flight's own pieces live on in the joined recording.
    for (const s of segments) if (s.own) await deleteRecording(s.recordingId);
  } catch (err) {
    // The stats still come from the frames that were read; the record just
    // cannot offer replay or charts.
    reportRecordingStorageFailure(err);
    return { analysis, truncatedAtMs };
  }
  return { analysis, truncatedAtMs, recordingId: saveAs };
}

export async function finalizeFlight(flight: FinishedFlight): Promise<void> {
  const { recordId, startTime, endTime } = flight;
  const recordNow = () => useHistoryStore.getState().records.find((r) => r.id === recordId);

  let gathered: GatheredFlight = {};
  try {
    gathered = await gatherFlight(flight, recordNow());
  } catch (err) {
    console.warn("[flight-lifecycle] loading the flight's recording failed", err);
  }
  const { analysis, recordingId, truncatedAtMs } = gathered;
  // With no recorded frames nothing was measured: the stats stay unset and
  // render as "—", never as a flown 0 km / 0 m.
  const flown = analysis && analysis.frameCount > 0 ? analysis : undefined;
  const stats = flown?.stats;

  const flightSeconds = Math.max(0, Math.round((endTime - startTime) / 1000));
  const draft = recordNow();
  if (!draft) return;
  if (flightSeconds > 0) useAircraftRegistryStore.getState().recordFlight(aircraftIdOf(draft), flightSeconds);

  // A lookup that found nothing at arm (no fix, no network) is tried again
  // from the landing point.
  const landing: GeoPoint | undefined =
    stats?.landingLat !== undefined && stats.landingLon !== undefined
      ? { lat: stats.landingLat, lon: stats.landingLon }
      : undefined;
  if (landing) {
    if (!draft.weatherSnapshot) addWeather(recordId, landing, startTime);
    if (!draft.takeoffPlaceName) addTakeoffPlace(recordId, landing);
    if (
      draft.takeoffLat !== undefined &&
      draft.takeoffLon !== undefined &&
      haversineDistance(draft.takeoffLat, draft.takeoffLon, landing.lat, landing.lon) > OTHER_PLACE_M
    ) {
      addLandingPlace(recordId, landing);
    }
  }

  const history = useHistoryStore.getState();
  history.updateRecord(recordId, {
    endTime,
    duration: flightSeconds,
    distance: stats?.distance,
    maxAlt: stats?.maxAlt,
    maxSpeed: stats?.maxSpeed,
    avgSpeed: stats?.avgSpeed,
    batteryStartV: stats?.batteryStartV,
    batteryEndV: stats?.batteryEndV,
    batteryUsed: stats?.batteryUsed,
    path: stats?.path ?? [],
    landingLat: landing?.lat,
    landingLon: landing?.lon,
    status: flight.status,
    recordingId,
    recordingSegments: undefined,
    // Telemetry is offered only when its recording was stored.
    hasTelemetry: recordingId !== undefined && (analysis === undefined || flown !== undefined),
    truncatedAtMs,
    events: flown?.events ?? [],
    flags: flown?.flags ?? [],
    health: flown?.health ?? {},
    sunMoon: draft.sunMoon ?? (landing && computeSunMoon(landing.lat, landing.lon, startTime)),
    phases: flown && flown.phases.length > 0 ? flown.phases : undefined,
    adherence: flown?.adherence,
    geofenceBreaches: flown?.geofenceBreaches?.length ? flown.geofenceBreaches : undefined,
    windEstimate: flown?.windEstimate,
  });
  await history.persistToIDB();
}
