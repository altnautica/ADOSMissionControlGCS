/**
 * @module drone-store
 * @description Live flight state of the SELECTED vehicle: connection, mode,
 * arm state, heartbeat, firmware. Single-slot by design.
 *
 * Arm state, mode, arm time and heartbeat are not written here by the bridge.
 * Their one write target is the node registry's FC entry (every heartbeat and
 * link loss lands there per drone); this store projects the selected node's
 * entry, so a selection switch shows the new drone's own last state at once
 * and a drone whose FC detached reads unknown, with the arm time and heartbeat
 * its lost link kept, if any. The other link fields (connection, system
 * status, firmware) are still the selected drone's bridge writes and reset to
 * unmeasured on a switch.
 *
 * Selection itself lives in `drone-manager.selectedDroneId` and nowhere else;
 * read `useDroneManager((s) => s.selectedDroneId)`.
 *
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { ConnectionState, FlightMode, ArmState } from "@/lib/types";
import type { FirmwareType } from "@/lib/protocol/types";
import { asFlightMode } from "@/lib/flight-mode";
import { useNodeRegistryStore } from "./node-registry/node-registry-store";
import { droneSelection } from "./drone-selection";

interface DroneStoreState {
  connectionState: ConnectionState;
  flightMode: FlightMode;
  previousMode: FlightMode;
  armState: ArmState;
  /**
   * When the vehicle last transitioned into `armed`, or null while disarmed.
   * Held across an `unknown` stretch (a lost link): the flight did not end
   * because the GCS stopped hearing it.
   *
   * Flight time has to be measured from here rather than from a component
   * effect: the cockpit clock used to start at `Date.now()` inside its own
   * `useEffect`, so it restarted at 0:00 on every remount — switching to the
   * map and back reset the flight timer mid-flight. It is a property of the
   * vehicle's arm state, not of whichever component happens to be mounted.
   */
  armedAt: number | null;
  lastHeartbeat: number;
  firmwareVersion: string;
  frameType: string;
  systemStatus: number;
  firmwareType: FirmwareType | null;

  setConnectionState: (state: ConnectionState) => void;
  setFlightMode: (mode: FlightMode) => void;
  setArmState: (state: ArmState) => void;
  setFirmwareInfo: (version: string, frame: string) => void;
  setSystemStatus: (status: number) => void;
  setFirmwareType: (type: FirmwareType | null) => void;
  /**
   * Return the link fields to "nothing measured" and re-project the
   * registry's fields for the current selection. Used when the selected
   * vehicle changes or the fleet is torn down.
   */
  resetForSelection: () => void;
}

const UNMEASURED = {
  connectionState: "disconnected",
  flightMode: "UNKNOWN",
  previousMode: "UNKNOWN",
  armState: "unknown",
  armedAt: null,
  lastHeartbeat: 0,
  firmwareVersion: "",
  frameType: "",
  systemStatus: 0,
  firmwareType: null,
} satisfies Partial<DroneStoreState>;

export const useDroneStore = create<DroneStoreState>((set) => ({
  ...UNMEASURED,

  setConnectionState: (connectionState) => set({ connectionState }),
  // Every HEARTBEAT re-reports the current mode. Only a real change moves the
  // previous mode; otherwise the second LOITER heartbeat after a pause would
  // overwrite AUTO and drop the paused-mission state a second after it began.
  setFlightMode: (flightMode) =>
    set((s) => (s.flightMode === flightMode ? s : { previousMode: s.flightMode, flightMode })),
  setArmState: (armState) => set({ armState }),
  setFirmwareInfo: (firmwareVersion, frameType) => set({ firmwareVersion, frameType }),
  setSystemStatus: (systemStatus) => set({ systemStatus }),
  setFirmwareType: (firmwareType) => set({ firmwareType }),
  resetForSelection: () => {
    set(UNMEASURED);
    syncSelectedFlightState();
  },
}));

/**
 * Project the selected node's registry arm state, mode, arm time and heartbeat
 * into this store. Runs on every registry change and on a selection switch; a
 * field is written only when it differs, so an unrelated registry change
 * notifies nobody here.
 */
export function syncSelectedFlightState(): void {
  const id = droneSelection().selectedDroneId;
  const entry = id ? useNodeRegistryStore.getState().getEntry(id) : undefined;
  const fc = entry?.fc;
  const lost = entry?.lostLink;
  const armState = fc?.armState ?? "unknown";
  const flightMode = asFlightMode(fc?.flightMode) ?? "UNKNOWN";
  const armedAt = fc?.armedAt ?? lost?.armedAt ?? null;
  const lastHeartbeat = fc?.lastHeartbeat ?? lost?.lastHeartbeat ?? 0;
  const s = useDroneStore.getState();
  if (s.armedAt !== armedAt || s.lastHeartbeat !== lastHeartbeat) {
    useDroneStore.setState({ armedAt, lastHeartbeat });
  }
  if (s.armState !== armState) s.setArmState(armState);
  if (s.flightMode !== flightMode) s.setFlightMode(flightMode);
}

useNodeRegistryStore.subscribe(syncSelectedFlightState);
