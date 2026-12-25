/**
 * @module agent/relayed-sessions
 * @description When an open relayed MAVLink session must end. Pure.
 *
 * A session to a drone behind a ground station rides a socket to the station,
 * which has its own liveness: a failed status poll, a slot table that could
 * not be read or a peer missing from one report says nothing about it. It ends
 * only on evidence that it is the wrong session: the drone or the station
 * changed how this browser reaches it, or a table read just now gives the
 * drone no slot, another MAVLink system id, or one it shares.
 * @license GPL-3.0-only
 */

import type { GroundFleetSlots } from "@/stores/ground-station/fleet-slots-store";

/** What an open relayed session was dialled for. */
export interface RelayedSession {
  /** The MAVLink system id the session is confined to. */
  systemId: number;
  /** The ground station whose endpoint it rides. */
  groundDeviceId: string;
}

export function relayedSessionIsOver(
  droneDeviceId: string,
  session: RelayedSession,
  known: {
    /** Devices this browser reaches directly: a paired drone has its own session. */
    directDeviceIds: ReadonlySet<string>;
    /** Ground stations this browser is paired with. */
    groundDeviceIds: ReadonlySet<string>;
    /** The session's station's slot table, when one was read. */
    table: GroundFleetSlots | undefined;
  },
): boolean {
  if (known.directDeviceIds.has(droneDeviceId)) return true;
  if (!known.groundDeviceIds.has(session.groundDeviceId)) return true;
  if (!known.table || known.table.stale) return false;
  const row = known.table.slots.find((r) => r.device_id === droneDeviceId);
  if (!row || row.system_id_conflict) return true;
  // A station that has yet to hear the drone again names no id.
  return row.fc_system_id !== null && row.fc_system_id !== session.systemId;
}
