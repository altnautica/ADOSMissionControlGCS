/**
 * @module drone-selection-reset
 * @description The single-slot and per-drone state the drone manager resets
 * when the selection moves, a drone is removed, or the whole fleet is
 * cleared. Kept apart from the manager so the lifecycle code reads as the
 * lifecycle and the fan-out list lives in one place.
 * @license GPL-3.0-only
 */

import { useTelemetryStore } from "./telemetry-store";
import { useDroneStore, syncSelectedFlightState } from "./drone-store";
import { droneSelection } from "./drone-selection";
import { useVideoStore } from "./video-store";
import { useVideoStreamsStore } from "./video-streams-store";
import { useAgentCapabilitiesStore } from "./agent-capabilities";
import { useTrailStore } from "./trail-store";
import { usePrearmBufferStore } from "./prearm-buffer-store";
import { useGroundStationStore } from "./ground-station-store";
import { useGeofenceStore } from "./geofence-store";
import { usePanelCacheStore } from "./panel-cache-store";
import { useUploadReceiptsStore } from "./upload-receipts-store";
import { useMissionStore } from "./mission-store";
import { useChecklistStore } from "./checklist-store";
import { invalidateParamList } from "./param-list-cache";
import { useMissionStateStore } from "@/lib/mission/mission-state";

/**
 * The selection moved to a different drone. Telemetry and trails are kept per
 * drone, so the surfaces just show the new drone's own; the remaining
 * cross-drone singletons clear so the new drone never shows the previous one's
 * state.
 */
export function resetForSelectionChange(previousId: string | null): void {
  useTelemetryStore.getState().showDrone(droneSelection().selectedDroneId);
  // The checklist session is per drone: the leaving drone's ticks and
  // verdicts must not read as the new drone's readiness.
  useChecklistStore.getState().resetSession();
  // The link fields reset to unmeasured (the previous heartbeat must not age
  // into a LINK STALE); arm state and mode re-project from the new drone's
  // registry entry.
  useDroneStore.getState().resetForSelection();
  // FENCE_STATUS is latched; the FC stops sending it once a breach clears,
  // so a previous drone's breach would stay lit over the new aircraft.
  useGeofenceStore.getState().clearBreachState();
  // Mission progress is the previous drone's MISSION_CURRENT.
  useMissionStore.setState({ currentWaypoint: null, progress: 0 });
  if (previousId) usePanelCacheStore.getState().clearForDrone(previousId);
  // Global single-value stores: the video pipeline, the per-agent
  // capabilities and the ground-station snapshot.
  useVideoStore.getState().clearForSelection();
  useAgentCapabilitiesStore.getState().clear();
  useGroundStationStore.getState().resetAll();
  // The per-drone stream switcher drives the video override just cleared;
  // drop the leaving drone's switcher so a return starts at its primary leg.
  if (previousId) useVideoStreamsStore.getState().clearForDevice(previousId);
}

/**
 * A drone's session went away: its telemetry record and trail go with it (the
 * store shows an empty record when it was the one shown). `wasSelected` is
 * whether it was the selected drone at removal: the latched breach only ever
 * holds the selected drone's state, so a background removal must not wipe the
 * drone the operator is watching.
 */
export function resetForRemovedDrone(id: string, wasSelected: boolean): void {
  useTelemetryStore.getState().removeDrone(id);
  useTrailStore.getState().clear(id);
  if (wasSelected) useGeofenceStore.getState().clearBreachState();
  usePanelCacheStore.getState().clearForDrone(id);
  // The next session starts with no mission observed.
  useMissionStateStore.getState().clear(id);
  // Its downloaded parameter list described the link that just went away.
  invalidateParamList(id);
  // The prearm STATUSTEXT buffer otherwise drains only on arm.
  usePrearmBufferStore.getState().clearForDrone(id);
  // After a disconnect the GCS no longer knows what the FC holds, so it stops
  // vouching for any mission, fence or rally upload to this drone.
  useUploadReceiptsStore.getState().clearForDrone(id);
}

/** The selected node has no session any more: decay its flight state. */
export function resetSelectedFlightState(): void {
  useDroneStore.getState().setConnectionState("disconnected");
  // Arm state, mode, arm time and heartbeat re-project from the registry,
  // whose FC entry was detached; a lost link keeps its last heartbeat there.
  syncSelectedFlightState();
  // Show the selection's record: an empty one while the node has no session,
  // none at all once the node left the fleet.
  useTelemetryStore.getState().showDrone(droneSelection().selectedDroneId);
}

/** The whole fleet was torn down. */
export function resetAllDroneState(droneIds: Iterable<string>): void {
  const telemetry = useTelemetryStore.getState();
  for (const id of droneIds) {
    telemetry.removeDrone(id);
    useMissionStateStore.getState().clear(id);
    useUploadReceiptsStore.getState().clearForDrone(id);
  }
  telemetry.showDrone(droneSelection().selectedDroneId);
  invalidateParamList();
  useDroneStore.getState().resetForSelection();
  useTrailStore.getState().clearAll();
  usePrearmBufferStore.getState().clearAll();
  useChecklistStore.getState().resetSession();
  useGeofenceStore.getState().clearBreachState();
}
