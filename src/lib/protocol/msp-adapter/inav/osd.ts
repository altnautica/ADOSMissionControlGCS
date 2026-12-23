/**
 * iNav OSD adapter functions: custom elements and the element layouts.
 *
 * @module protocol/msp-adapter/inav/osd
 */

import type { CommandResult } from '../../types'
import type { MspSerialQueue } from '../../msp/msp-serial-queue'
import { formatErrorMessage } from '@/lib/utils'
import {
  INAV_MSP,
  decodeMspINavCustomOsdElementsInfo,
  decodeMspINavCustomOsdElement,
} from '../../msp/msp-decoders-inav'
import type { INavCustomOsdElement, INavCustomOsdElementsInfo, INavOsdLayoutItem } from '@/lib/protocol/types/inav'
import {
  encodeMspINavSetCustomOsdElement,
  encodeMspINavSetOsdLayoutItem,
} from '../../msp/msp-encoders-inav'
import { NOT_CONNECTED, dv } from './helpers'

// ── Custom OSD elements ───────────────────────────────────────

async function readCustomOsdInfo(queue: MspSerialQueue): Promise<INavCustomOsdElementsInfo> {
  const frame = await queue.send(INAV_MSP.MSP2_INAV_CUSTOM_OSD_ELEMENTS)
  return decodeMspINavCustomOsdElementsInfo(dv(frame.payload))
}

/**
 * Read every custom OSD element the FC stores: the element count, part count
 * and text size come from MSP2_INAV_CUSTOM_OSD_ELEMENTS, then each element is
 * requested by index. Any failed frame fails the read.
 */
export async function inavGetCustomOsdElements(
  queue: MspSerialQueue | null,
): Promise<{ info: INavCustomOsdElementsInfo; elements: INavCustomOsdElement[] }> {
  if (!queue) throw new Error('Not connected')
  const info = await readCustomOsdInfo(queue)
  const elements: INavCustomOsdElement[] = []
  for (let i = 0; i < info.maxElements; i++) {
    const frame = await queue.send(INAV_MSP.MSP2_INAV_CUSTOM_OSD_ELEMENT, new Uint8Array([i]))
    elements.push(decodeMspINavCustomOsdElement(dv(frame.payload), i, info))
  }
  return { info, elements }
}

export async function inavSetCustomOsdElement(
  queue: MspSerialQueue | null,
  el: INavCustomOsdElement,
): Promise<CommandResult> {
  if (!queue) return NOT_CONNECTED
  try {
    const info = await readCustomOsdInfo(queue)
    await queue.send(INAV_MSP.MSP2_INAV_SET_CUSTOM_OSD_ELEMENTS, encodeMspINavSetCustomOsdElement(el, info))
    return { success: true, resultCode: 0, message: `Custom OSD element ${el.index} saved` }
  } catch (err) {
    return { success: false, resultCode: -1, message: formatErrorMessage(err) }
  }
}

// ── Element layouts ───────────────────────────────────────────
//
// The FC keeps several layouts, each with the U16 position word of every OSD
// element, and names neither in its replies: a reply is told by its length.

async function osdLayoutCounts(queue: MspSerialQueue): Promise<{ layouts: number; items: number }> {
  const { payload } = await queue.send(INAV_MSP.MSP2_INAV_OSD_LAYOUTS, undefined, (f) => f.payload.length === 2)
  return { layouts: payload[0], items: payload[1] }
}

/** The position word of every element, by layout. */
export async function inavGetOsdLayouts(queue: MspSerialQueue | null): Promise<number[][]> {
  if (!queue) throw new Error('Not connected')
  const { layouts, items } = await osdLayoutCounts(queue)
  const read: number[][] = []
  for (let layout = 0; layout < layouts; layout++) {
    const { payload } = await queue.send(INAV_MSP.MSP2_INAV_OSD_LAYOUTS, new Uint8Array([layout]), (f) => f.payload.length === items * 2)
    const words = dv(payload)
    read.push(Array.from({ length: items }, (_, item) => words.getUint16(item * 2, true)))
  }
  return read
}

/**
 * Place elements, one frame each. The FC writes to whatever index it is given,
 * past the end of its table too, so every index is checked against the counts
 * it reports before the first frame goes out.
 */
export async function inavSetOsdLayoutItems(queue: MspSerialQueue | null, changes: readonly INavOsdLayoutItem[]): Promise<CommandResult> {
  if (!queue) return NOT_CONNECTED
  try {
    const { layouts, items } = await osdLayoutCounts(queue)
    const within = (index: number, count: number) => Number.isInteger(index) && index >= 0 && index < count
    const outside = changes.find((c) => !within(c.layout, layouts) || !within(c.item, items))
    if (outside) {
      return { success: false, resultCode: -1, message: `OSD element ${outside.item} of layout ${outside.layout} is outside the ${layouts} layouts of ${items} elements this flight controller has` }
    }
    for (const change of changes) await queue.send(INAV_MSP.MSP2_INAV_OSD_SET_LAYOUT_ITEM, encodeMspINavSetOsdLayoutItem(change))
    return { success: true, resultCode: 0, message: `${changes.length} OSD elements placed` }
  } catch (err) {
    return { success: false, resultCode: -1, message: formatErrorMessage(err) }
  }
}

