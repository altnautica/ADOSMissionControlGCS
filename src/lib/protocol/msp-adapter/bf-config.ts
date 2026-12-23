/**
 * Betaflight binary config blocks over MSP: serial ports, OSD, LED strip,
 * receiver and DShot commands.
 *
 * Writes here only reach the FC's RAM; the page that saves ends with one
 * MSP_EEPROM_WRITE so the change survives a power cycle.
 *
 * @module protocol/msp-adapter/bf-config
 */

import type { CommandResult } from '../types'
import { MspErrorReply, isMspRefusal, type MspSerialQueue } from '../msp/msp-serial-queue'
import { assignableFunctions, readPortOwners, withPortOwners, writePortOwners } from './bf-port-owners'
import { MSP, MSP2 } from '../msp/msp-constants'
import { INAV_MSP } from '../msp/decoders/inav/constants'
import { decodeINavSerialConfig, decodeMspSerialConfig, decodeMspSerialConfig2, type MspSerialPort } from '../msp/decoders/config/serial'
import { decodeMspRxConfig, decodeMspRxMap, type BfRxConfig } from '../msp/decoders/config/rx'
import { encodeINavSetSerialConfig, encodeMspSetSerialConfig, encodeMspSetSerialConfig2, encodeMspSendDshotCommand, encodeMspSetRxConfig, encodeMspSetRxMap } from '../msp/encoders/config'
import { decodeMspOsdConfig, type MspOsdConfig, type MspOsdGeneralConfig } from '../msp/decoders/config/osd'
import { decodeInavLedStrip, decodeMspLedStripConfig, decodeMspLedColors, decodeMspLedStripModeColors } from '../msp/decoders/config/led'
import type { HsvColor, BfLedModeColor, StripLed } from '@/lib/protocol/types/betaflight'
import { encodeMspSetOsdConfig, encodeMspOsdCharWrite, encodeInavSetLed, encodeMspSetLedStripConfigEntry, encodeMspSetLedColors, encodeMspSetLedStripModeColor, encodeMspSetOsdGeneralConfig } from '../msp/encoders/osd-led'
import { decodeMspStatusEx } from '../msp/msp-decoders-status'
import { decodeMspVtxConfig } from '../msp/decoders/config/vtx'
import { decodeMspVtxTableBand, decodeMspVtxTablePowerLevel } from '../msp/msp-decoders-ext'
import type { BfProfiles, MspVtxTableBand, MspVtxTablePowerLevel } from '@/lib/protocol/types/betaflight'

const OK: CommandResult = { success: true, resultCode: 0, message: 'OK' }

function requireQueue(queue: MspSerialQueue | null): MspSerialQueue {
  if (!queue) throw new Error('Not connected to flight controller')
  return queue
}

async function read(queue: MspSerialQueue | null, cmd: number): Promise<DataView> {
  const p = (await requireQueue(queue).send(cmd)).payload
  return new DataView(p.buffer, p.byteOffset, p.byteLength)
}

// ── Serial ports (MSP2_COMMON_SERIAL_CONFIG, legacy MSP_CF_SERIAL_CONFIG) ──

/** How this firmware takes its ports: a table of U32 masks, one of U16 masks, or one setting per feature. */
export type BfSerialModel = 'mask32' | 'mask16' | 'owners'

/** Read the per-UART serial-port configuration and the function bits a port can take. */
export async function bfGetSerialConfig(queue: MspSerialQueue | null): Promise<{ ports: MspSerialPort[]; model: BfSerialModel; functions: number }> {
  let ports: MspSerialPort[]
  try {
    ports = decodeMspSerialConfig2(await read(queue, MSP2.MSP2_COMMON_SERIAL_CONFIG)).ports
  } catch (err) {
    if (!(err instanceof MspErrorReply)) throw err
    return { ports: decodeMspSerialConfig(await read(queue, MSP.MSP_CF_SERIAL_CONFIG)).ports, model: 'mask16', functions: 0xffff }
  }
  // At least the port this link runs on has a function, unless the masks are not in use.
  if (ports.some((p) => p.functions !== 0)) return { ports, model: 'mask32', functions: 0xffffffff }
  const owners = await readPortOwners(requireQueue(queue))
  if (!owners) return { ports, model: 'mask32', functions: 0xffffffff }
  return { ports: withPortOwners(ports, owners), model: 'owners', functions: assignableFunctions(owners) }
}

/** Write the serial-port configuration the way the read found it. */
export async function bfSetSerialConfig(queue: MspSerialQueue | null, ports: MspSerialPort[], model: BfSerialModel): Promise<CommandResult> {
  const q = requireQueue(queue)
  if (model === 'owners') {
    const owners = await readPortOwners(q)
    if (!owners) throw new Error('The flight controller no longer lists its port settings')
    return writePortOwners(q, ports, owners)
  }
  if (model === 'mask32') await q.send(MSP2.MSP2_COMMON_SET_SERIAL_CONFIG, encodeMspSetSerialConfig2(ports))
  else await q.send(MSP.MSP_SET_CF_SERIAL_CONFIG, encodeMspSetSerialConfig(ports))
  return OK
}

/** iNav's serial ports: MSP2 only, framed without a port count. */
export async function inavGetSerialConfig(queue: MspSerialQueue | null): Promise<MspSerialPort[]> {
  return decodeINavSerialConfig(await read(queue, MSP2.MSP2_COMMON_SERIAL_CONFIG)).ports
}

export async function inavSetSerialConfig(queue: MspSerialQueue | null, ports: MspSerialPort[]): Promise<CommandResult> {
  await requireQueue(queue).send(MSP2.MSP2_COMMON_SET_SERIAL_CONFIG, encodeINavSetSerialConfig(ports))
  return OK
}

/**
 * Send a DShot special command (beacon, spin direction, 3D mode, save). The
 * FC only acts on these while disarmed; fire-and-forget (no reply).
 */
export function bfSendDshotCommand(queue: MspSerialQueue | null, commandType: number, motorIndex: number, commands: number[]): CommandResult {
  requireQueue(queue).sendNoReply(MSP2.MSP2_SEND_DSHOT_COMMAND, encodeMspSendDshotCommand(commandType, motorIndex, commands))
  return OK
}

// ── OSD (MSP_OSD_CONFIG + character font) ────────────────────

export async function bfGetOsdConfig(queue: MspSerialQueue | null): Promise<MspOsdConfig> {
  return decodeMspOsdConfig(await read(queue, MSP.MSP_OSD_CONFIG))
}

/** The size of the character canvas; null on firmware that does not report it. */
export async function bfGetOsdCanvas(queue: MspSerialQueue | null): Promise<{ cols: number; rows: number } | null> {
  try {
    const { payload } = await requireQueue(queue).send(MSP.MSP_OSD_CANVAS)
    return payload[0] > 0 && payload[1] > 0 ? { cols: payload[0], rows: payload[1] } : null
  } catch (err) {
    if (isMspRefusal(err)) return null
    throw err
  }
}

/** Write the OSD config: optional general settings, then each element position. */
export async function bfWriteOsdLayout(
  queue: MspSerialQueue | null,
  items: Array<{ index: number; position: number }>,
  general?: MspOsdGeneralConfig,
): Promise<CommandResult> {
  const q = requireQueue(queue)
  if (general !== undefined) await q.send(MSP.MSP_SET_OSD_CONFIG, encodeMspSetOsdGeneralConfig(general))
  for (const it of items) await q.send(MSP.MSP_SET_OSD_CONFIG, encodeMspSetOsdConfig(it.index, it.position))
  return OK
}

/**
 * Upload a character font: one MSP_OSD_CHAR_WRITE per glyph. Glyphs go
 * straight to the OSD chip's own memory, so no EEPROM write follows.
 */
export async function bfUploadOsdFont(
  queue: MspSerialQueue | null,
  glyphs: Uint8Array[],
  onProgress?: (done: number, total: number) => void,
): Promise<CommandResult> {
  const q = requireQueue(queue)
  for (let i = 0; i < glyphs.length; i++) {
    await q.send(MSP.MSP_OSD_CHAR_WRITE, encodeMspOsdCharWrite(i, glyphs[i]))
    onProgress?.(i + 1, glyphs.length)
  }
  return { success: true, resultCode: 0, message: `Wrote ${glyphs.length} glyphs` }
}

// ── LED strip ────────────────────────────────────────────────

export async function mspGetLedStrip(queue: MspSerialQueue | null, inav: boolean): Promise<StripLed[]> {
  return inav
    ? decodeInavLedStrip(await read(queue, INAV_MSP.MSP2_INAV_LED_STRIP_CONFIG_EX))
    : decodeMspLedStripConfig(await read(queue, MSP.MSP_LED_STRIP_CONFIG))
}

/** Write the given LEDs, one MSP write each. */
export async function mspSetLedStrip(queue: MspSerialQueue | null, leds: readonly { index: number; led: StripLed }[], inav: boolean): Promise<CommandResult> {
  const q = requireQueue(queue)
  for (const { index, led } of leds) {
    if (inav) await q.send(INAV_MSP.MSP2_INAV_SET_LED_STRIP_CONFIG_EX, encodeInavSetLed(index, led))
    else await q.send(MSP.MSP_SET_LED_STRIP_CONFIG, encodeMspSetLedStripConfigEntry(index, led))
  }
  return OK
}

/** Read the 16-entry configurable HSV colour palette (MSP_LED_COLORS 46). */
export async function bfGetLedColors(queue: MspSerialQueue | null): Promise<HsvColor[]> {
  return decodeMspLedColors(await read(queue, MSP.MSP_LED_COLORS))
}

/** Write the full HSV colour palette (MSP_SET_LED_COLORS 47). */
export async function bfSetLedColors(queue: MspSerialQueue | null, colors: HsvColor[]): Promise<CommandResult> {
  await requireQueue(queue).send(MSP.MSP_SET_LED_COLORS, encodeMspSetLedColors(colors))
  return OK
}

/** Read the mode/special/aux colour assignments (MSP_LED_STRIP_MODECOLOR 127). */
export async function bfGetLedStripModeColors(queue: MspSerialQueue | null): Promise<BfLedModeColor[]> {
  return decodeMspLedStripModeColors(await read(queue, MSP.MSP_LED_STRIP_MODECOLOR))
}

/** Set mode colours (one MSP_SET_LED_STRIP_MODECOLOR 221 per entry). */
export async function bfSetLedStripModeColors(queue: MspSerialQueue | null, entries: BfLedModeColor[]): Promise<CommandResult> {
  const q = requireQueue(queue)
  for (const e of entries) {
    await q.send(MSP.MSP_SET_LED_STRIP_MODECOLOR, encodeMspSetLedStripModeColor(e.mode, e.fun, e.color))
  }
  return OK
}

// ── Receiver (MSP_RX_CONFIG / MSP_RX_MAP) ────────────────────

/** Read the receiver config (leading fields + raw payload for round-trip). */
export async function bfGetRxConfig(queue: MspSerialQueue | null): Promise<BfRxConfig> {
  return decodeMspRxConfig(await read(queue, MSP.MSP_RX_CONFIG))
}

/** Write the receiver config (echoes the raw payload with edited fields patched). */
export async function bfSetRxConfig(queue: MspSerialQueue | null, cfg: BfRxConfig): Promise<CommandResult> {
  await requireQueue(queue).send(MSP.MSP_SET_RX_CONFIG, encodeMspSetRxConfig(cfg))
  return OK
}

export async function bfGetRxMap(queue: MspSerialQueue | null): Promise<number[]> {
  return decodeMspRxMap((await requireQueue(queue).send(MSP.MSP_RX_MAP)).payload)
}

export async function bfSetRxMap(queue: MspSerialQueue | null, map: number[]): Promise<CommandResult> {
  await requireQueue(queue).send(MSP.MSP_SET_RX_MAP, encodeMspSetRxMap(map))
  return OK
}

// ── VTX table power levels (MSP_VTXTABLE_POWERLEVEL) ──

/** iNav leaves out the frequency Betaflight sends, so its power count sits at byte 10. */
const INAV_VTX_POWER_COUNT = 10

/**
 * The VTX table's power levels: `BF_VTX_POWER` is a 1-based index into this
 * table, and each entry carries the label the VTX table assigns it. Empty when
 * the FC has no VTX table.
 */
export async function mspGetVtxPowerLevels(queue: MspSerialQueue | null, betaflight: boolean): Promise<MspVtxTablePowerLevel[]> {
  const reply = await read(queue, MSP.MSP_VTX_CONFIG)
  let count: number
  if (betaflight) {
    const config = decodeMspVtxConfig(reply)
    count = config.vtxTableAvailable ? config.vtxTablePowerLevels : 0
  } else {
    // iNav answers a lone "unknown device" byte without a VTX.
    count = reply.byteLength > INAV_VTX_POWER_COUNT ? reply.getUint8(INAV_VTX_POWER_COUNT) : 0
  }
  const levels: MspVtxTablePowerLevel[] = []
  for (let level = 1; level <= count; level++) {
    const p = (await requireQueue(queue).send(MSP.MSP_VTXTABLE_POWERLEVEL, Uint8Array.of(level))).payload
    levels.push(decodeMspVtxTablePowerLevel(new DataView(p.buffer, p.byteOffset, p.byteLength)))
  }
  return levels
}

/**
 * The bands of Betaflight's VTX table in the order `BF_VTX_BAND` numbers them,
 * from 1; null when the firmware keeps no table of its own, as iNav.
 */
export async function mspGetVtxBands(queue: MspSerialQueue | null, betaflight: boolean): Promise<MspVtxTableBand[] | null> {
  if (!betaflight) return null
  const config = decodeMspVtxConfig(await read(queue, MSP.MSP_VTX_CONFIG))
  if (!config.vtxTableAvailable) return null
  const bands: MspVtxTableBand[] = []
  for (let band = 1; band <= config.vtxTableBands; band++) {
    const p = (await requireQueue(queue).send(MSP.MSP_VTXTABLE_BAND, Uint8Array.of(band))).payload
    bands.push(decodeMspVtxTableBand(new DataView(p.buffer, p.byteOffset, p.byteLength)))
  }
  return bands
}

// ── PID and rate profiles ─────────────────────────────────────

/** Betaflight CONTROL_RATE_PROFILE_COUNT; the status frame does not carry it. */
const RATE_PROFILES = 4
/** MSP_SELECT_SETTING: this bit makes the index a rate profile. */
const RATE_PROFILE_MASK = 0x80

export async function bfGetProfiles(queue: MspSerialQueue | null): Promise<BfProfiles> {
  const status = decodeMspStatusEx(await read(queue, MSP.MSP_STATUS_EX))
  return { pid: status.currentProfile, pidCount: status.profileCount, rate: status.rateProfile, rateCount: RATE_PROFILES }
}

/** The FC answers either way but ignores a PID profile switch while armed, so the result is read back. */
export async function bfSelectProfile(queue: MspSerialQueue | null, kind: 'pid' | 'rate', index: number): Promise<CommandResult> {
  await requireQueue(queue).send(MSP.MSP_SELECT_SETTING, new Uint8Array([kind === 'rate' ? index | RATE_PROFILE_MASK : index]))
  const now = await bfGetProfiles(queue)
  return now[kind] === index ? OK : { success: false, resultCode: -1, message: `The flight controller stayed on profile ${now[kind] + 1}` }
}
