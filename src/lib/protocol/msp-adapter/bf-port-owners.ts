/**
 * Serial ports on Betaflight firmware where each feature names its own port.
 *
 * Older firmware keeps one function mask per port and takes the whole table in
 * one message. Newer firmware keeps the port with the feature that uses it
 * (`gps_uart`, `msp_1_uart`, …), always reports the masks as zero and has no
 * message to write them. Those settings are read and written by name over
 * MSP2_CLI_SETTING and presented as the same per-port masks.
 *
 * @module protocol/msp-adapter/bf-port-owners
 */

import type { CommandResult } from '../types'
import type { MspSerialPort } from '../msp/decoders/config/serial'
import { MspErrorReply, type MspSerialQueue } from '../msp/msp-serial-queue'
import { MSP2 } from '../msp/msp-constants'

const NONE = 'NONE'
const BIT = { msp: 1 << 0, rxSerial: 1 << 6, lidar: 1 << 15, frskyOsd: 1 << 16, vtxMsp: 1 << 17 }

type BaudField = 'mspBaudRate' | 'gpsBaudRate' | 'telemetryBaudRate' | 'blackboxBaudRate'

/** Features with one port and one function bit. */
const SINGLE: readonly { uart: string; bit: number; baud?: [setting: string, field: BaudField] }[] = [
  { uart: 'gps_uart', bit: 1 << 1, baud: ['gps_baud', 'gpsBaudRate'] },
  { uart: 'rx_uart', bit: BIT.rxSerial },
  { uart: 'blackbox_uart', bit: 1 << 7, baud: ['blackbox_baud', 'blackboxBaudRate'] },
  { uart: 'esc_sensor_uart', bit: 1 << 10 },
  { uart: 'rcdevice_uart', bit: 1 << 14 },
  { uart: 'gimbal_uart', bit: 1 << 18 },
  { uart: 'osd_custom_text_uart', bit: 1 << 20, baud: ['osd_custom_text_baud', 'telemetryBaudRate'] },
]
/** Both sensors share one function bit; a newly chosen port goes to the first one the firmware has. */
const LIDAR = ['rangefinder_uart', 'opticalflow_uart'] as const
const SLOTS = [1, 2, 3] as const
const TELEMETRY_BITS: Readonly<Record<string, number>> = {
  FRSKY_HUB: 1 << 2, HOTT: 1 << 3, LTM: 1 << 4, SMARTPORT: 1 << 5, MAVLINK: 1 << 9, IBUS: 1 << 12,
}
const VTX_BITS: Readonly<Record<string, number>> = { SMARTAUDIO: 1 << 11, TRAMP: 1 << 13, MSP: BIT.vtxMsp }
const TELEMETRY_MASK = Object.values(TELEMETRY_BITS).reduce((a, b) => a | b, 0)

/** Baud names by index, the order the per-port baud fields use. */
const BAUDS = ['AUTO', '9600', '19200', '38400', '57600', '115200', '230400', '250000',
  '400000', '460800', '500000', '921600', '1000000', '1500000', '2000000', '2470000']

const SETTINGS: readonly string[] = [
  ...SINGLE.flatMap((f) => (f.baud ? [f.uart, f.baud[0]] : [f.uart])),
  ...LIDAR,
  ...SLOTS.flatMap((n) => [`msp_${n}_uart`, `msp_${n}_baud`, `telemetry_${n}_uart`, `telemetry_${n}_protocol`, `telemetry_${n}_baud`]),
  'vtx_uart', 'vtx_type', 'osd_uart', 'osd_displayport_device',
]

export type PortOwners = Map<string, string>

function portName(identifier: number): string {
  if (identifier === 20) return 'VCP'
  if (identifier >= 30 && identifier < 40) return `SOFT${identifier - 29}`
  if (identifier >= 40 && identifier < 50) return `LPUART${identifier - 39}`
  if (identifier >= 70 && identifier < 80) return `PIOUART${identifier - 70}`
  return `UART${identifier - 50}`
}

/** The reverse of `portName`; null for NONE and a name this build does not know. */
function portIdentifier(name: string): number | null {
  if (name === 'VCP') return 20
  const [, kind, number] = /^(SOFT|LPUART|PIOUART|UART)(\d+)$/.exec(name) ?? []
  if (!kind) return null
  return Number(number) + { SOFT: 29, LPUART: 39, PIOUART: 70, UART: 50 }[kind as 'SOFT' | 'LPUART' | 'PIOUART' | 'UART']
}

/**
 * The board leaves a port out of its list while the feature on it cannot use
 * one, a GPS that comes over MSP. Its owner still names it, so it stays here:
 * otherwise nothing could be moved off it again.
 */
function unlisted(ports: readonly MspSerialPort[], owners: PortOwners): MspSerialPort[] {
  const named = [...owners].flatMap(([setting, value]) => (setting.endsWith('_uart') ? portIdentifier(value) ?? [] : []))
  const listed = new Set(ports.map((p) => p.identifier))
  return [...new Set(named)].filter((identifier) => !listed.has(identifier))
    .map((identifier) => ({ identifier, functions: 0, mspBaudRate: 0, gpsBaudRate: 0, telemetryBaudRate: 0, blackboxBaudRate: 0 }))
}

async function cliSetting(queue: MspSerialQueue, line: string): Promise<string> {
  const reply = new TextDecoder().decode((await queue.send(MSP2.MSP2_CLI_SETTING, new TextEncoder().encode(line))).payload)
  return reply.slice(reply.indexOf('=') + 1).replace(/\0.*$/, '').trim()
}

/** The owner settings this build has, or null when the firmware keeps masks per port. */
export async function readPortOwners(queue: MspSerialQueue): Promise<PortOwners | null> {
  const owners: PortOwners = new Map()
  // Every build of this firmware has the first MSP slot, so it tells the two apart.
  for (const name of ['msp_1_uart', ...SETTINGS.filter((s) => s !== 'msp_1_uart')]) {
    // A feature that is left out has no speed or type either, and slots go with the first one.
    const owner = name.replace(/_(baud|type|protocol|displayport_device)$/, '_uart')
    if (owner !== name && !owners.has(owner)) continue
    if (/^telemetry_[23]_uart$/.test(name) && !owners.has('telemetry_1_uart')) continue
    try {
      owners.set(name, await cliSetting(queue, name))
    } catch (err) {
      // An error reply names a setting this build leaves out; a lost link is a failed read.
      if (!(err instanceof MspErrorReply)) throw err
      if (name === 'msp_1_uart') return null
    }
  }
  return owners
}

/** The function bits this build can put on a port. */
export function assignableFunctions(owners: PortOwners): number {
  let mask = BIT.msp
  for (const f of SINGLE) if (owners.has(f.uart)) mask |= f.bit
  if (LIDAR.some((s) => owners.has(s))) mask |= BIT.lidar
  if (owners.has('telemetry_1_uart')) mask |= TELEMETRY_MASK
  if (owners.has('vtx_uart')) mask |= Object.values(VTX_BITS).reduce((a, b) => a | b, 0)
  if (owners.has('osd_uart')) mask |= BIT.frskyOsd
  return mask
}

/** `ports` with the functions and speeds their owners give them. */
export function withPortOwners(ports: readonly MspSerialPort[], owners: PortOwners): MspSerialPort[] {
  return [...ports, ...unlisted(ports, owners)].sort((a, b) => a.identifier - b.identifier).map((port) => {
    const name = portName(port.identifier)
    const at = (setting: string) => owners.get(setting) === name
    let functions = 0
    for (const f of SINGLE) if (at(f.uart)) functions |= f.bit
    if (LIDAR.some(at)) functions |= BIT.lidar
    for (const n of SLOTS) {
      if (at(`msp_${n}_uart`)) functions |= BIT.msp
      if (at(`telemetry_${n}_uart`)) functions |= TELEMETRY_BITS[owners.get(`telemetry_${n}_protocol`) ?? ''] ?? 0
    }
    if (at('vtx_uart')) functions |= VTX_BITS[owners.get('vtx_type') ?? ''] ?? 0
    if (at('osd_uart')) {
      const device = owners.get('osd_displayport_device')
      if (device === 'FRSKYOSD') functions |= BIT.frskyOsd
      else if (device === 'MSP') functions |= BIT.msp
    }
    // A video transmitter or OSD on MSP opens the port as MSP by itself.
    if (functions & BIT.vtxMsp) functions |= BIT.msp
    return { ...port, functions }
  })
}

/**
 * The settings to change so that `owners` gives `ports`. Assignments that still
 * hold keep their slot. Throws when the table asks for more than the firmware
 * has: a feature on two ports, or more MSP or telemetry ports than slots.
 */
export function planPortOwners(ports: readonly MspSerialPort[], owners: PortOwners): [setting: string, value: string][] {
  const next = new Map(owners)
  const byName = new Map(ports.map((p) => [portName(p.identifier), p]))
  const wants = (port: string | undefined, bit: number) => ((byName.get(port ?? '')?.functions ?? 0) & bit) !== 0
  const portsWith = (bit: number) => [...byName].filter(([, p]) => (p.functions & bit) !== 0).map(([name]) => name)
  const only = (bit: number, what: string): string => {
    const list = portsWith(bit)
    if (list.length > 1) throw new Error(`${what} can use one port; ${list.join(' and ')} are set`)
    return list[0] ?? NONE
  }
  const known = (setting: string) => byName.has(next.get(setting) ?? '')
  /** Point a one-port feature at `port`, leaving one already on no listed port alone. */
  const move = (setting: string, port: string) => {
    if (next.has(setting) && (port !== NONE || known(setting))) next.set(setting, port)
  }

  for (const f of SINGLE) {
    if (!next.has(f.uart)) continue
    const port = only(f.bit, f.uart.replace(/_uart$/, '').replaceAll('_', ' '))
    move(f.uart, port)
    if (f.baud && port !== NONE) next.set(f.baud[0], BAUDS[byName.get(port)![f.baud[1]]] ?? 'AUTO')
  }

  for (const s of LIDAR) if (known(s) && !wants(next.get(s), BIT.lidar)) next.set(s, NONE)
  for (const port of portsWith(BIT.lidar)) {
    if (LIDAR.some((s) => next.get(s) === port)) continue
    const free = LIDAR.find((s) => next.get(s) === NONE)
    if (!free) throw new Error(`No range sensor is free for ${port}`)
    next.set(free, port)
  }

  if (next.has('vtx_uart')) {
    const port = only(VTX_BITS.SMARTAUDIO | VTX_BITS.TRAMP | VTX_BITS.MSP, 'The video transmitter')
    const kinds = Object.keys(VTX_BITS).filter((k) => wants(port, VTX_BITS[k]))
    if (kinds.length > 1) throw new Error(`${port} can speak one video transmitter protocol`)
    if (VTX_BITS[next.get('vtx_type') ?? ''] || kinds[0]) move('vtx_uart', port)
    if (kinds[0]) next.set('vtx_type', kinds[0])
  }

  if (next.has('osd_uart')) {
    const frsky = only(BIT.frskyOsd, 'The OSD')
    if (frsky !== NONE) {
      next.set('osd_uart', frsky)
      next.set('osd_displayport_device', 'FRSKYOSD')
    } else {
      const device = next.get('osd_displayport_device')
      const released = device === 'FRSKYOSD' || (device === 'MSP' && !wants(next.get('osd_uart'), BIT.msp))
      if (released && known('osd_uart')) next.set('osd_uart', NONE)
    }
  }

  const mspSlots = SLOTS.map((n) => `msp_${n}_uart`).filter((s) => next.has(s))
  for (const s of mspSlots) if (known(s) && !wants(next.get(s), BIT.msp)) next.set(s, NONE)
  for (const port of portsWith(BIT.msp)) {
    let slot = mspSlots.find((s) => next.get(s) === port)
    const opened = next.get('osd_uart') === port && next.get('osd_displayport_device') === 'MSP'
    if (!slot && !opened && !wants(port, BIT.vtxMsp)) {
      slot = mspSlots.find((s) => next.get(s) === NONE)
      if (!slot) throw new Error(`MSP can use ${mspSlots.length} ports; there is no room for ${port}`)
      next.set(slot, port)
    }
    if (slot) next.set(slot.replace('_uart', '_baud'), BAUDS[byName.get(port)!.mspBaudRate] ?? 'AUTO')
  }

  const telemetry = SLOTS.filter((n) => next.has(`telemetry_${n}_uart`))
  for (const n of telemetry) {
    const bit = TELEMETRY_BITS[next.get(`telemetry_${n}_protocol`) ?? '']
    if (bit && known(`telemetry_${n}_uart`) && !wants(next.get(`telemetry_${n}_uart`), bit)) {
      next.set(`telemetry_${n}_uart`, NONE)
      next.set(`telemetry_${n}_protocol`, NONE)
    }
  }
  for (const [kind, bit] of Object.entries(TELEMETRY_BITS)) {
    for (const port of portsWith(bit)) {
      let slot = telemetry.find((n) => next.get(`telemetry_${n}_uart`) === port && next.get(`telemetry_${n}_protocol`) === kind)
      slot ??= telemetry.find((n) => next.get(`telemetry_${n}_protocol`) === NONE)
      if (!slot) throw new Error(`Telemetry can use ${telemetry.length} outputs; there is no room for ${port}`)
      next.set(`telemetry_${slot}_protocol`, kind)
      next.set(`telemetry_${slot}_uart`, port)
      next.set(`telemetry_${slot}_baud`, BAUDS[byName.get(port)!.telemetryBaudRate] ?? 'AUTO')
    }
  }

  // Released ports first, so no port has two owners on the way.
  return [...next].filter(([setting, value]) => owners.get(setting) !== value)
    .sort(([, a], [, b]) => Number(b === NONE) - Number(a === NONE))
}

/** Write what changed, setting by setting; the first refused one stops the write. */
export async function writePortOwners(queue: MspSerialQueue, ports: readonly MspSerialPort[], owners: PortOwners): Promise<CommandResult> {
  for (const [setting, value] of planPortOwners(ports, owners)) {
    const kept = await cliSetting(queue, `${setting} = ${value}`)
    if (kept !== value) throw new Error(`The flight controller kept ${setting} at ${kept || 'its old value'}`)
  }
  return { success: true, resultCode: 0, message: 'OK' }
}
