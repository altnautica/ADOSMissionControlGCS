/**
 * @module agent/relayed-sessions
 * @description When an open relayed MAVLink session must end. Pure.
 *
 * A session to a drone behind a ground station rides a socket to the station,
 * which has its own liveness: a failed status poll, a table that could not be
 * read or a peer missing from one report says nothing about it. The station
 * confines it to its drone, whatever system ids the fleet uses. It ends only on
 * evidence that it is the wrong session: this browser reaches the drone or the
 * station another way, another station now holds the drone's link, a table read
 * just now no longer lists the drone, or the drone's flight controller took
 * another system id, which the session's commands have to carry.
 * @license GPL-3.0-only
 */

import type { GroundFleet } from "@/stores/ground-station/fleet-members-store";

/** What an open relayed session was dialled for. */
export interface RelayedSession {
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
    /** The station whose current table names a link to the drone, if any. */
    linkedTo: string | undefined;
    /** The session's station's fleet table, when one was read. */
    fleet: GroundFleet | undefined;
    /** The system id the open session's flight controller answered with. */
    systemId: number | undefined;
  },
): boolean {
  if (known.directDeviceIds.has(droneDeviceId)) return true;
  if (!known.groundDeviceIds.has(session.groundDeviceId)) return true;
  if (known.linkedTo !== undefined && known.linkedTo !== session.groundDeviceId) return true;
  if (known.fleet?.stale !== false) return false;
  const member = known.fleet.doc.members.find((m) => m.device_id === droneDeviceId);
  if (!member) return true;
  return known.systemId !== undefined && member.system_id !== null && member.system_id !== known.systemId;
}
