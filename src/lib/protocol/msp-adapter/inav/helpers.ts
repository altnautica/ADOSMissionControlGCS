/**
 * Shared helpers for the iNav MSP adapter section modules: error constants
 * and small payload decoders used by more than one file.
 *
 * @module protocol/msp-adapter/inav/helpers
 */

import type { CommandResult, MissionItem } from '../../types'

export const NOT_CONNECTED: CommandResult = { success: false, resultCode: -1, message: 'Not connected' }

/**
 * Decode MSP_WP_GETINFO response.
 * Payload: U8 reserved, U8 most waypoints the FC can hold, U8 mission valid,
 * U8 waypoints in the mission. Null when the reply is too short to say.
 */
export function decodeWpGetInfo(payload: Uint8Array): { waypointCount: number; valid: boolean } | null {
  if (payload.length < 4) return null
  return { waypointCount: payload[3], valid: payload[2] !== 0 }
}

const MAV_CMD_DO_CHANGE_SPEED = 178

/**
 * The mission item each iNav waypoint carries: `[n - 1]` is the item index of
 * waypoint n. A speed item is part of the waypoints after it and has no number
 * of its own.
 */
export function waypointItemSeqs(items: readonly MissionItem[]): number[] {
  return items.flatMap((item, i) => (item.command === MAV_CMD_DO_CHANGE_SPEED ? [] : [i]))
}

/** Build a DataView over an MSP payload without an intermediate copy. */
export function dv(payload: Uint8Array): DataView {
  return new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
}
