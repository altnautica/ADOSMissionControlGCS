/**
 * iNav OSD adapter functions: custom elements.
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
import type { INavCustomOsdElement, INavCustomOsdElementsInfo } from '@/lib/protocol/types/inav'
import {
  encodeMspINavSetCustomOsdElement,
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

// ── Programming Framework ─────────────────────────────────────

