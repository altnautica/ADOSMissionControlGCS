/**
 * Flight lifecycle — turn arm/disarm transitions into FlightRecord rows.
 *
 * The drone-manager bridge calls {@link notifyArmed} from inside its
 * heartbeat handler. We track per-drone armed state here (independent of
 * `drone-store`, which is single-drone) and on each transition we:
 *
 *  - disarmed → armed: start a recorder slot, create a draft FlightRecord
 *    with `status: "in_progress"`, persist it to IDB, store the draft id.
 *  - armed → disarmed: finish the record from its recordings.
 *
 * A drone that comes back armed after its link dropped is still on the same
 * flight: recording continues in a new segment and landing joins them.
 *
 * Importing this module has no side effects beyond defining the per-drone
 * state map. Helpers live in flight-lifecycle/.
 *
 * @module flight-lifecycle
 * @license GPL-3.0-only
 */

import { activeRecordingFor, startRecordingFor } from "./telemetry-recorder";
import { useHistoryStore } from "@/stores/history-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { useMissionStore } from "@/stores/mission-store";
import { droneSelection } from "@/stores/drone-selection";
import { planWireSettings } from "@/stores/mission-transfer";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { receiptFor } from "@/stores/upload-receipts-store";
import { missionContentHash } from "./mission-upload";
import { computeSunMoon } from "./environment/sun-moon";
import type { FlightRecord, SysStatusData } from "./types";
import { cryptoRandomId } from "./flight-lifecycle/geo";
import { operatorSnapshot } from "./flight-lifecycle/operator";
import { addTakeoffPlace, addWeather, patchRecord } from "./flight-lifecycle/enrichment";
import { finalizeFlight, type RecordingSegment } from "./flight-lifecycle/finalize";
import { recoverInterruptedFlights } from "./flight-lifecycle/recovery";
import { capturePreflightSnapshot, captureGeofenceSnapshot } from "./flight-lifecycle/snapshots";

// Re-export for external consumers (typed FlightStats shape).
export { computeFlightStats } from "./flight-lifecycle/stats";
export type { FlightStats } from "./flight-lifecycle/stats";

// ── Per-drone lifecycle state ────────────────────────────────

interface DroneLifecycleState {
  armed: boolean;
  recordId: string;
  droneName: string;
  armTime: number;
  /** The recordings that hold this flight, in order. */
  segments: RecordingSegment[];
  /** The link dropped in flight; the next armed heartbeat resumes recording. */
  linkRestarted?: boolean;
}

export interface ArmSnapshot {
  /** Last-known position (lat, lon) for takeoff / landing coords. Optional. */
  lat?: number;
  lon?: number;
  /** Last-known GPS fix type of this drone; below 2 means no position fix. */
  gpsFixType?: number;
  /** This drone's latest SYS_STATUS, for the preflight sensor bitmasks. */
  sysStatus?: SysStatusData;
  /**
   * True when this drone is the operator's selected drone. The geofence
   * editor holds the selected drone's fence, so only its record gets it.
   */
  selected?: boolean;
}

const _state = new Map<string, DroneLifecycleState>();

// ── Public API ───────────────────────────────────────────────

/**
 * Notify the lifecycle that {@link droneId}'s armed flag is currently {@link armed}.
 * Compares against the previous value and triggers an arm/disarm transition only
 * on change. Safe to call on every heartbeat.
 *
 * Call site: {@link bridgeTelemetry} inside `protocol.onHeartbeat`.
 */
export function notifyArmed(
  droneId: string,
  droneName: string,
  armed: boolean,
  snapshot: ArmSnapshot = {},
): void {
  const state = _state.get(droneId);
  if ((state?.armed ?? false) === armed) {
    if (state?.linkRestarted) resumeRecording(droneId, state);
    return;
  }

  if (armed) {
    handleArm(droneId, droneName, snapshot);
  } else {
    // Fire-and-forget — disarm finalization is async (loads frames from IDB).
    void handleDisarm(droneId);
  }
}

/** A new session opened for {@link droneId}. A flight still in the air goes on. */
export function notifySessionStarted(droneId: string): void {
  const state = _state.get(droneId);
  if (state?.armed) state.linkRestarted = true;
}

/** Finish the flights an earlier page left in progress. Call once at start. */
export function recoverFlights(): Promise<void> {
  return recoverInterruptedFlights((recordId) => [..._state.values()].some((s) => s.recordId === recordId));
}

/** Test/teardown helper. Forgets a drone's lifecycle state. */
export function clearLifecycleState(droneId: string): void {
  _state.delete(droneId);
}

// ── Arm / disarm handlers ────────────────────────────────────

/**
 * The recording that carries the flight from here. One already running
 * (record-on-connect, the REC button) is used as it is and the flight cut out
 * of it later; otherwise the lifecycle starts its own when the setting is on.
 */
function openSegment(droneId: string, droneName: string): RecordingSegment | undefined {
  const active = activeRecordingFor(droneId);
  if (active) return { recordingId: active.recordingId, own: false };
  if (!useSettingsStore.getState().autoRecordOnArm) return undefined;
  try {
    return { recordingId: startRecordingFor(droneId, droneName), own: true };
  } catch (err) {
    console.warn("[flight-lifecycle] startRecordingFor failed", err);
    return undefined;
  }
}

/** The drone is back and still armed: go on recording the same flight. */
function resumeRecording(droneId: string, state: DroneLifecycleState): void {
  state.linkRestarted = false;
  const segment = openSegment(droneId, state.droneName);
  if (!segment || state.segments.some((s) => s.recordingId === segment.recordingId)) return;
  state.segments.push(segment);
  patchRecord(state.recordId, { recordingSegments: state.segments.map((s) => s.recordingId) });
}

function handleArm(droneId: string, droneName: string, snapshot: ArmSnapshot): void {
  const startTime = Date.now();

  const segment = openSegment(droneId, droneName);

  // A 0,0 position or a GPS without a fix is "no position yet", not a
  // takeoff point: the autopilot reports zeros before it has an estimate.
  // Disarm fills the site in from the landing coordinates instead.
  const armPosition =
    snapshot.lat !== undefined &&
    snapshot.lon !== undefined &&
    !(snapshot.lat === 0 && snapshot.lon === 0) &&
    (snapshot.gpsFixType === undefined || snapshot.gpsFixType >= 2)
      ? { lat: snapshot.lat, lon: snapshot.lon }
      : undefined;

  // Freeze pilot + aircraft snapshots into the new record so
  // future compliance exports keep working even if the operator edits
  // these fields later.
  const frozen = operatorSnapshot(droneId, droneName);

  // Freeze the pre-flight checklist + prearm bitmask snapshot.
  const preflight = capturePreflightSnapshot(droneId, snapshot.sysStatus);

  // Sun / moon snapshot at arm time, iff we have a position fix.
  // Disarm will retry with landing coords when arm had no lock.
  const sunMoon = armPosition ? computeSunMoon(armPosition.lat, armPosition.lon, startTime) : undefined;

  // Freeze the mission the vehicle holds so the disarm-time adherence calc
  // has something to compare against, even if the operator edits the plan
  // mid-flight or the app crashes. Only a plan this drone acknowledged
  // uploading (its receipt matches the plan's content hash) is the flown
  // mission; anything else would compare the flight against the wrong route.
  const mission = useMissionStore.getState();
  const plannedWaypoints = mission.waypoints;
  const receipt = receiptFor("mission", droneId);
  const onVehicle =
    receipt !== undefined &&
    plannedWaypoints.length > 0 &&
    receipt.contentHash === missionContentHash(plannedWaypoints, planWireSettings(mission, droneSelection().drones.get(droneId)?.protocol));
  const library = usePlanLibraryStore.getState();
  const missionId = onVehicle ? receipt.contentHash : undefined;
  const missionName = onVehicle
    ? library.plans.find((p) => p.id === library.activePlanId)?.name
    : undefined;
  const missionWaypoints = onVehicle
    ? plannedWaypoints.map((w) => ({ lat: w.lat, lon: w.lon, alt: w.alt }))
    : undefined;

  // Freeze the geofence snapshot at arm time so disarm forensics can
  // detect breaches even if the user edits the fence after the flight
  // ends. The fence editor belongs to the selected drone.
  const geofenceSnapshot = snapshot.selected ? captureGeofenceSnapshot() : undefined;

  const draft: FlightRecord = {
    id: cryptoRandomId(),
    droneId,
    droneName,
    date: startTime,
    startTime,
    endTime: startTime,
    duration: 0,
    waypointCount: 0,
    status: "in_progress",
    takeoffLat: armPosition?.lat,
    takeoffLon: armPosition?.lon,
    recordingId: segment?.own ? segment.recordingId : undefined,
    recordingSegments: segment ? [segment.recordingId] : undefined,
    hasTelemetry: false,
    updatedAt: startTime,
    ...frozen,
    preflight,
    sunMoon,
    missionId,
    missionName,
    missionWaypoints,
    geofenceSnapshot,
  };

  const history = useHistoryStore.getState();
  history.addRecord(draft);
  void history.persistToIDB();

  _state.set(droneId, {
    armed: true,
    recordId: draft.id,
    droneName,
    armTime: startTime,
    segments: segment ? [segment] : [],
  });

  // An arm before the stores finished loading from IndexedDB froze empty
  // pilot/aircraft fields. Freeze them again once loaded.
  void Promise.all([
    useOperatorProfileStore.getState().ensureLoaded(),
    useAircraftRegistryStore.getState().ensureLoaded(),
  ]).then(() => {
    const loaded = operatorSnapshot(droneId, droneName);
    if (JSON.stringify(loaded) === JSON.stringify(frozen)) return;
    patchRecord(draft.id, loaded);
  });

  if (armPosition) {
    addWeather(draft.id, armPosition, startTime);
    addTakeoffPlace(draft.id, armPosition);
  }
}

async function handleDisarm(droneId: string): Promise<void> {
  const flight = _state.get(droneId);
  if (!flight) return;
  _state.set(droneId, { ...flight, armed: false });
  await finalizeFlight({
    recordId: flight.recordId,
    droneId,
    droneName: flight.droneName,
    startTime: flight.armTime,
    endTime: Date.now(),
    segments: flight.segments,
    status: "completed",
  });
  // A quick re-arm while this flight was finalizing already stored the next
  // flight's state; it is not this handler's to delete.
  if (_state.get(droneId)?.recordId === flight.recordId) _state.delete(droneId);
}
