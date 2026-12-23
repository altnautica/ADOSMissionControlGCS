/**
 * Mode ranges (AUX switch → flight mode) and adjustment ranges (AUX switch →
 * in-flight tuning) over MSP, for Betaflight and iNav.
 *
 * Reads return every slot the FC has, in slot order, empty ones included
 * (an empty slot has rangeStart >= rangeEnd). Writes name the slots they
 * change and touch no other: both firmwares report a range whose mode is not
 * active as mode 0, which is ARM, so a slot written back as it was read can
 * turn into an arming range.
 *
 * @module protocol/msp-adapter/ranges
 */

import type { CommandResult } from '../types'
import type { SlotWrite } from '../types/protocol/facets'
import type { MspSerialQueue } from '../msp/msp-serial-queue'
import { MSP } from '../msp/msp-constants'
import {
  decodeMspAdjustmentRanges,
  decodeMspBoxIds,
  decodeMspBoxNames,
  decodeMspModeRanges,
  type MspAdjustmentRange,
  type MspModeBox,
  type MspModeRange,
} from '../msp/msp-decoders-status'
import { encodeMspSetModeRange } from '../msp/encoders/config'
import { encodeMspSetAdjustmentRange } from '../msp/encoders/tuning'
import { formatErrorMessage } from '@/lib/utils'

function view(p: Uint8Array): DataView {
  return new DataView(p.buffer, p.byteOffset, p.byteLength)
}

function requireQueue(queue: MspSerialQueue | null): MspSerialQueue {
  if (!queue) throw new Error('Not connected to flight controller')
  return queue
}

/** Betaflight answers its mode names and ids this many at a time, and page 0 when asked for none. */
const BOX_PAGE = 32
const page = (n: number) => (n === 0 ? undefined : Uint8Array.of(n))

/** The permanent ids of the FC's modes, in the order its status bits use. `paged` for Betaflight. */
export async function mspGetBoxIds(queue: MspSerialQueue | null, paged: boolean): Promise<number[]> {
  const q = requireQueue(queue)
  const all: number[] = []
  for (let n = 0; ; n++) {
    const { ids } = decodeMspBoxIds(view((await q.send(MSP.MSP_BOXIDS, page(n))).payload))
    // Firmware older than the pages answers every one with its first.
    if (n > 0 && ids[0] === all[0]) return all
    all.push(...ids)
    if (!paged || ids.length < BOX_PAGE) return all
  }
}

/** The modes this FC offers, by permanent box id. `paged` for Betaflight. */
export async function mspGetModeBoxes(queue: MspSerialQueue | null, paged: boolean): Promise<MspModeBox[]> {
  const q = requireQueue(queue)
  const ids = await mspGetBoxIds(q, paged)
  const names: string[] = []
  for (let n = 0; n === 0 || n * BOX_PAGE < ids.length; n++) {
    names.push(...decodeMspBoxNames(view((await q.send(MSP.MSP_BOXNAMES, page(n))).payload)).names)
    if (!paged) break
  }
  if (names.length !== ids.length) {
    throw new Error(`Flight controller reported ${names.length} mode names but ${ids.length} mode ids`)
  }
  return names.map((name, i) => ({ id: ids[i], name }))
}

/**
 * Read every mode-range slot. With `linked` (Betaflight), each slot also
 * carries its AND/OR logic and linked mode from MSP_MODE_RANGES_EXTRA.
 */
export async function mspGetModeRanges(queue: MspSerialQueue | null, linked: boolean): Promise<MspModeRange[]> {
  const q = requireQueue(queue)
  const ranges = decodeMspModeRanges(view((await q.send(MSP.MSP_MODE_RANGES)).payload))
  if (!linked) return ranges
  // U8 count, then per slot: U8 permanent id, U8 modeLogic, U8 linkedTo.
  const extra = (await q.send(MSP.MSP_MODE_RANGES_EXTRA)).payload
  const count = Math.min(extra[0] ?? 0, ranges.length)
  for (let i = 0; i < count; i++) {
    const off = 1 + i * 3
    if (off + 2 >= extra.length) break
    ranges[i] = { ...ranges[i], modeLogic: extra[off + 1], linkedTo: extra[off + 2] }
  }
  return ranges
}

async function writeSlots<T>(
  changes: readonly SlotWrite<T>[],
  what: string,
  send: (index: number, rule: T) => Promise<unknown>,
): Promise<CommandResult> {
  for (const { index, rule } of changes) {
    try {
      await send(index, rule)
    } catch (err) {
      return { success: false, resultCode: -1, message: `${what} slot ${index} was not written: ${formatErrorMessage(err)}` }
    }
  }
  return { success: true, resultCode: 0, message: `${changes.length} ${what}s written` }
}

/**
 * Write the given slots. With `linked` (Betaflight) every one also carries
 * modeLogic and linkedTo, so a cleared slot cannot keep following another mode.
 */
export async function mspSetModeRanges(
  queue: MspSerialQueue | null,
  changes: readonly SlotWrite<MspModeRange>[],
  linked: boolean,
): Promise<CommandResult> {
  const q = requireQueue(queue)
  return writeSlots(changes, 'mode range', (index, r) => q.send(MSP.MSP_SET_MODE_RANGE, encodeMspSetModeRange(
    { index, ...r },
    linked ? { modeLogic: r.modeLogic ?? 0, linkedTo: r.linkedTo ?? 0 } : undefined,
  )))
}

/** Read every adjustment-range slot. */
export async function mspGetAdjustmentRanges(queue: MspSerialQueue | null): Promise<MspAdjustmentRange[]> {
  const q = requireQueue(queue)
  return decodeMspAdjustmentRanges(view((await q.send(MSP.MSP_ADJUSTMENT_RANGES)).payload))
}

/** Write the given slots. The centre and scale go along where the read had them. */
export async function mspSetAdjustmentRanges(
  queue: MspSerialQueue | null,
  changes: readonly SlotWrite<MspAdjustmentRange>[],
): Promise<CommandResult> {
  const q = requireQueue(queue)
  return writeSlots(changes, 'adjustment range', (index, r) =>
    q.send(MSP.MSP_SET_ADJUSTMENT_RANGE, encodeMspSetAdjustmentRange(index, r, r.center !== undefined)))
}
