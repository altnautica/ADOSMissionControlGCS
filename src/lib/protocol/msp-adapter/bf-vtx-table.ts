/**
 * Betaflight's VTX table: the bands and channels a video transmitter is tuned
 * by, and its power steps. The board keeps the counts with the transmitter's
 * settings and each band and step on its own.
 *
 * @module protocol/msp-adapter/bf-vtx-table
 */

import type { CommandResult } from '../types'
import type { BfVtxTable, MspVtxTableBand, MspVtxTablePowerLevel } from '../types/betaflight'
import { MSP } from '../msp/msp-constants'
import { decodeMspVtxConfig } from '../msp/decoders/config/vtx'
import { decodeMspVtxTableBand, decodeMspVtxTablePowerLevel } from '../msp/msp-decoders-ext'
import type { MspSerialQueue } from '../msp/msp-serial-queue'
import { encodeMspSetVtxTableBand, encodeMspSetVtxTablePowerLevel } from '../msp/encoders/osd-led'
import { toWriteFrames } from '../msp/virtual-params/write-layouts'

const view = (p: Uint8Array) => new DataView(p.buffer, p.byteOffset, p.byteLength)

/** iNav leaves out the frequency Betaflight sends, so its power count sits at byte 10. */
const INAV_VTX_POWER_COUNT = 10

async function readLevels(queue: MspSerialQueue, count: number): Promise<MspVtxTablePowerLevel[]> {
  const levels: MspVtxTablePowerLevel[] = []
  for (let level = 1; level <= count; level++) {
    levels.push(decodeMspVtxTablePowerLevel(view((await queue.send(MSP.MSP_VTXTABLE_POWERLEVEL, Uint8Array.of(level))).payload)))
  }
  return levels
}

/** Betaflight's whole table; null when the firmware was built without one. */
export async function bfGetVtxTable(queue: MspSerialQueue): Promise<BfVtxTable | null> {
  const config = decodeMspVtxConfig(view((await queue.send(MSP.MSP_VTX_CONFIG)).payload))
  if (!config.vtxTableAvailable) return null
  const bands: MspVtxTableBand[] = []
  for (let band = 1; band <= config.vtxTableBands; band++) {
    bands.push(decodeMspVtxTableBand(view((await queue.send(MSP.MSP_VTXTABLE_BAND, Uint8Array.of(band))).payload)))
  }
  return { channels: config.vtxTableChannels, bands, powerLevels: await readLevels(queue, config.vtxTablePowerLevels) }
}

/**
 * The power steps the power setting counts through, from 1, on either firmware.
 * Empty when the board has no table or, on iNav, no transmitter.
 */
export async function mspGetVtxPowerLevels(queue: MspSerialQueue, betaflight: boolean): Promise<MspVtxTablePowerLevel[]> {
  const { payload } = await queue.send(MSP.MSP_VTX_CONFIG)
  // iNav answers a lone "unknown device" byte without a VTX.
  if (!betaflight) return readLevels(queue, payload[INAV_VTX_POWER_COUNT] ?? 0)
  const config = decodeMspVtxConfig(view(payload))
  return readLevels(queue, config.vtxTableAvailable ? config.vtxTablePowerLevels : 0)
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Write what differs from `saved`. Another number of bands, channels or steps
 * empties the board's table first, so then all of it is sent.
 */
export async function bfSetVtxTable(queue: MspSerialQueue, table: BfVtxTable, saved: BfVtxTable): Promise<CommandResult> {
  const resized = table.channels !== saved.channels || table.bands.length !== saved.bands.length || table.powerLevels.length !== saved.powerLevels.length
  if (resized) {
    const { payload } = await queue.send(MSP.MSP_VTX_CONFIG)
    const [settings] = toWriteFrames(MSP.MSP_VTX_CONFIG, payload, (frame) => frame)
    await queue.send(MSP.MSP_SET_VTX_CONFIG, Uint8Array.of(...settings, table.bands.length, table.channels, table.powerLevels.length, 1))
  }
  for (const [i, band] of table.bands.entries()) {
    if (resized || !same(band, saved.bands[i])) await queue.send(MSP.MSP_SET_VTXTABLE_BAND, encodeMspSetVtxTableBand({ ...band, bandNumber: i + 1 }))
  }
  for (const [i, level] of table.powerLevels.entries()) {
    if (resized || !same(level, saved.powerLevels[i])) await queue.send(MSP.MSP_SET_VTXTABLE_POWERLEVEL, encodeMspSetVtxTablePowerLevel({ ...level, powerNumber: i + 1 }))
  }
  return { success: true, resultCode: 0, message: 'VTX table written' }
}
