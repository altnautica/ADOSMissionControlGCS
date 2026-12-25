/**
 * iNav mission + safehome + geozone adapter functions.
 *
 * @module protocol/msp-adapter/inav/mission
 */

import type { CommandResult, MissionItem } from '../../types'
import { isMspRefusal, type MspSerialQueue } from '../../msp/msp-serial-queue'
import { formatErrorMessage } from '@/lib/utils'
import {
  INAV_MSP,
  INAV_LIMITS,
  decodeMspWp,
  decodeMspINavSafehome,
  decodeMspINavGeozone,
  decodeMspINavGeozoneVertex,
  INAV_WP_FLAG_LAST,
  INAV_WP_ACTION,
  encodeMspSetWp,
  encodeMspINavSetSafehome,
} from '../../msp/msp-decoders-inav'
import type { INavWaypoint, INavSafehome, INavGeozone, INavGeozoneVertex, INavFwApproach } from '@/lib/protocol/types/inav'
import {
  encodeMspINavSetGeozone,
  encodeMspINavSetGeozoneVertex,
} from '../../msp/msp-encoders-inav'
import {
  translateToInavWaypoints,
  translateFromInavWaypoints,
} from '@/lib/mission/inav-translator'
import { inavGetFwApproach, inavSetFwApproach } from './fw-approach'
import { NOT_CONNECTED, decodeWpGetInfo, dv } from './helpers'

/**
 * Read the mission from the FC. Rejects when not connected or when any frame
 * fails, so a partial or failed read never stands in for the FC's mission; an
 * FC that holds no mission resolves `[]`.
 */
export async function inavDownloadMission(
  queue: MspSerialQueue | null,
  missionIndex = 0,
): Promise<MissionItem[]> {
  if (!queue) throw new Error(NOT_CONNECTED.message)
  // Switch multi-mission slot if requested
  if (missionIndex > 0) {
    const loadPayload = new Uint8Array([missionIndex])
    await queue.send(INAV_MSP.MSP_WP_MISSION_LOAD, loadPayload)
  }

  // Query how many WPs are loaded
  const infoFrame = await queue.send(INAV_MSP.MSP_WP_GETINFO)
  const info = decodeWpGetInfo(infoFrame.payload)
  if (!info) throw new Error('The flight controller did not say how many waypoints it holds')
  const { waypointCount } = info
  if (waypointCount === 0) return []

  const waypoints: INavWaypoint[] = []
  for (let i = 0; i < waypointCount; i++) {
    const wpNumber = i + 1 // WP numbers are 1-based
    // The reply carries its WP number: a late reply to the previous WP's
    // retry must not land in this slot.
    const frame = await queue.send(INAV_MSP.MSP_WP, new Uint8Array([wpNumber]), (f) => decodeMspWp(dv(f.payload)).number === wpNumber)
    waypoints.push(decodeMspWp(dv(frame.payload)))
  }

  return translateFromInavWaypoints(waypoints)
}

// ── Mission upload ───────────────────────────────────────────

/**
 * Upload a mission to the FC via MSP_SET_WP, then save it via
 * MSP_WP_MISSION_SAVE.
 *
 * iNav cannot store an empty mission, so an empty upload replaces the stored
 * mission with a single return-to-home item flagged last: the previous
 * mission is gone from the FC, and the result says what the FC now holds.
 */
export async function inavUploadMission(
  queue: MspSerialQueue | null,
  items: MissionItem[],
  missionIndex = 0,
): Promise<CommandResult> {
  if (!queue) return NOT_CONNECTED
  try {
    const waypoints: INavWaypoint[] = items.length === 0
      ? [{ number: 1, action: INAV_WP_ACTION.RTH, lat: 0, lon: 0, altitude: 0, p1: 0, p2: 0, p3: 0, flag: INAV_WP_FLAG_LAST }]
      : translateToInavWaypoints(items)

    // Ensure last WP is marked
    const last = waypoints.at(-1)
    if (last) last.flag = INAV_WP_FLAG_LAST

    for (const wp of waypoints) {
      const payload = encodeMspSetWp(wp)
      await queue.send(INAV_MSP.MSP_SET_WP, payload)
    }

    // Save to EEPROM / multi-mission slot
    const savePayload = new Uint8Array([missionIndex])
    await queue.send(INAV_MSP.MSP_WP_MISSION_SAVE, savePayload)

    if (items.length === 0) {
      return { success: true, resultCode: 0, message: 'Mission cleared: iNav holds no empty mission, so the FC now holds a single return-to-home item' }
    }
    return { success: true, resultCode: 0, message: `Uploaded ${items.length} waypoints` }
  } catch (err) {
    return { success: false, resultCode: -1, message: `Mission upload failed: ${formatErrorMessage(err)}` }
  }
}

// ── Safehome download ─────────────────────────────────────────

/**
 * Download every safehome slot the FC has (MAX_SAFE_HOMES). Disabled slots
 * come back with enabled=false. Any failed frame fails the download, so a
 * partial read never stands in for the FC's table.
 */
export async function inavDownloadSafehomes(
  queue: MspSerialQueue | null,
): Promise<INavSafehome[]> {
  if (!queue) throw new Error('Not connected')
  const results: INavSafehome[] = []
  for (let i = 0; i < INAV_LIMITS.SAFEHOMES; i++) {
    const frame = await queue.send(INAV_MSP.MSP2_INAV_SAFEHOME, new Uint8Array([i]), (f) => decodeMspINavSafehome(dv(f.payload)).index === i)
    results.push(decodeMspINavSafehome(dv(frame.payload)))
  }
  return results
}

// ── Safehome upload ───────────────────────────────────────────

/** The slot's landing approach, or null when the build has none: it refuses the question. */
async function approachOf(queue: MspSerialQueue, index: number): Promise<INavFwApproach | null> {
  try {
    return await inavGetFwApproach(queue, index)
  } catch (err) {
    if (isMspRefusal(err)) return null
    throw err
  }
}

/**
 * Write the given safehomes, each to its own slot, and leave the others alone.
 *
 * The FC clears a slot's landing approach whenever its safehome is written, so
 * every approach is read before the first write and written back after its
 * safehome. An approach that could not be read stops the upload with nothing
 * changed. A failure part-way names the slots that did change.
 */
export async function inavUploadSafehomes(
  queue: MspSerialQueue | null,
  safehomes: readonly INavSafehome[],
): Promise<CommandResult> {
  if (!queue) return NOT_CONNECTED
  const outOfRange = safehomes.find((s) => s.index < 0 || s.index >= INAV_LIMITS.SAFEHOMES)
  if (outOfRange) {
    return { success: false, resultCode: -1, message: `Safehome ${outOfRange.index} is outside the ${INAV_LIMITS.SAFEHOMES} slots this flight controller has` }
  }
  const written: number[] = []
  let slot = 0
  try {
    const approaches: (INavFwApproach | null)[] = []
    for (const home of safehomes) {
      slot = home.index
      approaches.push(await approachOf(queue, slot))
    }
    for (const [i, home] of safehomes.entries()) {
      slot = home.index
      await queue.send(INAV_MSP.MSP2_INAV_SET_SAFEHOME, encodeMspINavSetSafehome(home))
      const approach = approaches[i]
      if (approach) {
        const kept = await inavSetFwApproach(queue, approach)
        if (!kept.success) throw new Error(`its landing approach was cleared: ${kept.message}`)
      }
      written.push(slot)
    }
  } catch (err) {
    const done = written.length === 0 ? 'no slots were written' : `slots ${written.join(', ')} were written`
    return { success: false, resultCode: -1, message: `Safehome slot ${slot} failed (${formatErrorMessage(err)}); ${done}` }
  }
  return { success: true, resultCode: 0, message: `Wrote ${written.length} safehome slots` }
}

// ── Geozone download ──────────────────────────────────────────

/** iNav geozone shape value for a circle (centre vertex plus radius). */
const GEOZONE_SHAPE_CIRCULAR = 0

/**
 * Download every configured geozone and its vertices. A slot with no vertices
 * is unused and is skipped. A circular zone is read as its centre vertex,
 * whose reply carries the radius. Any failed frame fails the whole download,
 * so a partial read never stands in for the FC's zones.
 */
export async function inavDownloadGeozones(
  queue: MspSerialQueue | null,
): Promise<{ zones: INavGeozone[]; vertices: INavGeozoneVertex[] }> {
  if (!queue) throw new Error(NOT_CONNECTED.message)
  const zones: INavGeozone[] = []
  const vertices: INavGeozoneVertex[] = []
  for (let i = 0; i < INAV_LIMITS.GEOZONES; i++) {
    const zoneFrame = await queue.send(INAV_MSP.MSP2_INAV_GEOZONE, new Uint8Array([i]), (f) => decodeMspINavGeozone(dv(f.payload)).number === i)
    const zone = decodeMspINavGeozone(dv(zoneFrame.payload))
    if (zone.vertexCount === 0) continue
    zones.push(zone)

    const fetchCount = zone.shape === GEOZONE_SHAPE_CIRCULAR ? 1 : zone.vertexCount
    for (let v = 0; v < fetchCount; v++) {
      const vFrame = await queue.send(INAV_MSP.MSP2_INAV_GEOZONE_VERTEX, new Uint8Array([i, v]), (f) => {
        const vertex = decodeMspINavGeozoneVertex(dv(f.payload))
        return vertex.geozoneId === i && vertex.vertexIdx === v
      })
      vertices.push(decodeMspINavGeozoneVertex(dv(vFrame.payload)))
    }
  }
  return { zones, vertices }
}

// ── Geozone upload ────────────────────────────────────────────

/** The vertex slots each of the zones takes on the FC now. */
async function verticesHeld(queue: MspSerialQueue, zones: readonly INavGeozone[]): Promise<Map<number, number>> {
  const held = new Map<number, number>()
  for (const { number } of zones) {
    const frame = await queue.send(INAV_MSP.MSP2_INAV_GEOZONE, new Uint8Array([number]), (f) => decodeMspINavGeozone(dv(f.payload)).number === number)
    held.set(number, decodeMspINavGeozone(dv(frame.payload)).vertexCount)
  }
  return held
}

/** Tries for one vertex, each after the zone said it does not hold it. */
const VERTEX_TRIES = 3

/** Whether the zone holds this vertex; it refuses the question for one it lacks. */
async function holdsVertex(queue: MspSerialQueue, { geozoneId, vertexIdx }: INavGeozoneVertex): Promise<boolean> {
  try {
    await queue.send(INAV_MSP.MSP2_INAV_GEOZONE_VERTEX, new Uint8Array([geozoneId, vertexIdx]), (f) => {
      const held = decodeMspINavGeozoneVertex(dv(f.payload))
      return held.geozoneId === geozoneId && held.vertexIdx === vertexIdx
    })
    return true
  } catch (err) {
    if (isMspRefusal(err)) return false
    throw err
  }
}

/**
 * Add one vertex. The FC stores a second copy of a vertex it is sent twice, so
 * one whose answer was lost is asked for before it is sent again.
 */
async function writeVertex(queue: MspSerialQueue, vertex: INavGeozoneVertex): Promise<void> {
  const frame = encodeMspINavSetGeozoneVertex(vertex)
  for (let attempt = 1; ; attempt++) {
    try {
      await queue.send(INAV_MSP.MSP2_INAV_SET_GEOZONE_VERTEX, frame, undefined, 0)
      return
    } catch (err) {
      if (isMspRefusal(err) || attempt === VERTEX_TRIES) throw err
      if (await holdsVertex(queue, vertex)) return
    }
  }
}

/**
 * Write the given zones, each to its own slot, and leave the others alone. A
 * zone without vertices clears its slot. Each zone frame resets that zone's
 * vertices on the FC, so its vertices follow it; a circular zone sends only its
 * centre vertex, which carries the radius.
 *
 * All zones share one vertex table and the FC refuses a vertex once it is full,
 * so the zones that give up vertices go before the ones that take more.
 */
export async function inavUploadGeozones(
  queue: MspSerialQueue | null,
  zones: readonly INavGeozone[],
  vertices: readonly INavGeozoneVertex[],
): Promise<CommandResult> {
  if (!queue) return NOT_CONNECTED
  const outOfRange = zones.find((z) => z.number < 0 || z.number >= INAV_LIMITS.GEOZONES)
  if (outOfRange) {
    return { success: false, resultCode: -1, message: `Geozone ${outOfRange.number} is outside the ${INAV_LIMITS.GEOZONES} slots this flight controller has` }
  }
  try {
    const held = await verticesHeld(queue, zones)
    const growth = (z: INavGeozone) => z.vertexCount - (held.get(z.number) ?? 0)
    for (const zone of zones.toSorted((a, b) => growth(a) - growth(b))) {
      await queue.send(INAV_MSP.MSP2_INAV_SET_GEOZONE, encodeMspINavSetGeozone(zone))
      const own = vertices.filter((v) => v.geozoneId === zone.number)
      for (const vertex of zone.shape === GEOZONE_SHAPE_CIRCULAR ? own.slice(0, 1) : own) {
        await writeVertex(queue, vertex)
      }
    }
    return { success: true, resultCode: 0, message: `Wrote ${zones.length} geozones` }
  } catch (err) {
    return { success: false, resultCode: -1, message: `Geozone upload failed: ${formatErrorMessage(err)}` }
  }
}

// ── Battery config ────────────────────────────────────────────

