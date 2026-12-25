/**
 * The drone manager store's state and actions.
 *
 * @license GPL-3.0-only
 */
import type { DroneProtocol, Transport, VehicleInfo } from "@/lib/protocol/types";
import type { ConnectionMeta } from "@/lib/connection-meta";
import type { ManagedDrone } from "./drone-manager";

/** Identity that arrives or changes after connect: the board and release
 * (AUTOPILOT_VERSION), and the kind of aircraft a mixer profile makes it. */
export interface VehicleIdentityPatch extends Partial<Pick<VehicleInfo, "vehicleClass" | "vehicleType">> {
  boardId?: number;
  firmwareVersionString?: string;
}

export interface DroneManagerState {
  drones: Map<string, ManagedDrone>;
  selectedDroneId: string | null;

  addDrone: (
    id: string,
    name: string,
    protocol: DroneProtocol,
    transport: Transport,
    vehicleInfo: VehicleInfo,
    connectionMeta?: ConnectionMeta,
    /** `ownsFleetRow`: the session creates its own registry row (a direct
     * FC). `autoSelect` (default true): select the drone when it is the only
     * managed session; a background bridge passes false so a session it opens
     * never moves the operator's selection. */
    options?: { ownsFleetRow?: boolean; autoSelect?: boolean },
  ) => void;
  removeDrone: (id: string) => void;
  /**
   * Intentional disconnect: marks the drone intentional, stops any reconnect
   * cycle for it, forgets a lost link, then removes it.
   */
  disconnectDrone: (id: string) => void;
  /**
   * Remove a drone whose link is known to be gone before its transport says
   * so. Its node row keeps the lost link, as after an unexpected close.
   */
  loseDrone: (id: string) => void;
  /**
   * Patch identity that arrived after connect into `vehicleInfo` and the
   * stamped `connectionMeta.vehicle`, so a reconnect compares the full
   * identity (board id included).
   */
  updateVehicleIdentity: (id: string, patch: VehicleIdentityPatch) => void;
  /**
   * Swap the transport associated with a ManagedDrone in place. Used by the
   * SLCAN flash arbiter to survive a tear-down and re-open of the same USB
   * port without triggering the unexpected-disconnect path. The caller is
   * responsible for opening the new transport first and re-attaching it to
   * the protocol; this action only re-binds the close handler and refreshes
   * the stored transport reference. If the drone no longer exists in the
   * store (already removed by an earlier close handler) this is a no-op.
   */
  swapTransport: (id: string, nextTransport: Transport) => void;
  /**
   * Mark a drone's next transport close as intentional. The SLCAN arbiter
   * sets this before calling `protocol.disconnect()` so the close handler
   * does not fire the unexpected-disconnect cleanup path.
   */
  markIntentionalDisconnect: (id: string) => void;
  /**
   * Add a secondary transport as a link to an existing drone.
   * The protocol validates that the new transport reaches the same MAVLink sysid.
   * Returns success/error from the protocol.
   */
  attachLinkToDrone: (
    droneId: string,
    transport: Transport,
  ) => Promise<{ ok: true; linkId: string } | { ok: false; error: string }>;
  /** Remove a secondary link by id. If it's the last remaining link, the drone is removed. */
  detachLinkFromDrone: (droneId: string, linkId: string) => Promise<void>;
  /**
   * Select a node, or none. Leaving a drone that would act on losing this
   * station asks first, and the selection moves only on a yes. `onSelected`
   * runs once `id` is selected, at once when nothing had to be asked, so
   * whatever follows the switch (opening a tab, a route) goes there.
   */
  selectDrone: (id: string | null, onSelected?: () => void) => void;
  getSelectedProtocol: () => DroneProtocol | null;
  getSelectedDrone: () => ManagedDrone | null;
  clear: () => void;
}
