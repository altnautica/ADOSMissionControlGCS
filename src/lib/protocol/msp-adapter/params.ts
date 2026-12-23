/**
 * MSP adapter — virtual parameter system.
 *
 * MSP doesn't have named parameters. This module resolves the named
 * virtual parameters of `msp/virtual-params` (the single registry) against
 * MSP config payloads, and iNav's lowercase named settings through the
 * settings client.
 *
 * @module protocol/msp-adapter-params
 */

import type { ParameterValue, ParameterCallback, CommandResult } from '../types'
import { formatErrorMessage } from '@/lib/utils'
import { isMspRefusal, type MspSerialQueue } from '../msp/msp-serial-queue'
import { ProfileChangedError } from '../msp/profile-guard'
import type { MspBlocks } from './blocks'
import { SettingsListIncompleteError, SettingType, type SettingInfo, type SettingsClient } from '../msp/settings'
import type { ParameterReadOptions } from '../types/protocol'
import { ParamAbsentError, ParamDownloadIncompleteError } from '../mavlink-adapter/params'
import { VIRTUAL_PARAMS, getParamsByReadCmd, type VirtualParamDef } from '../msp/virtual-params'
import { MSP_SIMPLIFIED_TUNING, isReported } from '../msp/virtual-params/types'
import { toWriteFrames } from '../msp/virtual-params/write-layouts'
import { MAV_PARAM_TYPE } from '../param-value-codec'

const NOT_CONNECTED: CommandResult = {
  success: false, resultCode: -1, message: 'Not connected',
}

/** Registry value type → MAV_PARAM_TYPE for the grid's type column. */
const MAV_TYPE_BY_VIRTUAL_TYPE: Record<VirtualParamDef['type'], number> = {
  uint8: MAV_PARAM_TYPE.UINT8,
  int8: MAV_PARAM_TYPE.INT8,
  uint16: MAV_PARAM_TYPE.UINT16,
  int16: MAV_PARAM_TYPE.INT16,
  uint32: MAV_PARAM_TYPE.UINT32,
  float: MAV_PARAM_TYPE.REAL32,
}

/** Registry names in a fixed order, so indices are stable across reads. */
const VIRTUAL_PARAM_NAMES = Array.from(VIRTUAL_PARAMS.keys())

/** Map an iNav setting_type_e (VAR_UINT8=0 .. VAR_FLOAT=5, VAR_STRING=6) to a
 * MAV_PARAM_TYPE for the grid's type column. */
export function inavTypeToMavType(t: number): number {
  switch (t) {
    case 0: return MAV_PARAM_TYPE.UINT8
    case 1: return MAV_PARAM_TYPE.INT8
    case 2: return MAV_PARAM_TYPE.UINT16
    case 3: return MAV_PARAM_TYPE.INT16
    case 4: return MAV_PARAM_TYPE.UINT32
    default: return MAV_PARAM_TYPE.REAL32
  }
}

const VALID_SETTING_NAME = /^[a-z][a-z0-9_]+$/

export interface MspParamContext {
  queue: MspSerialQueue | null
  /** The Betaflight messages behind the virtual parameters; null before a connect. */
  blocks: MspBlocks | null
  /** The 1.x MSP API version the board reported: it decides what some fields mean. */
  apiMinor: number
  paramNameCache: string[]
  parameterCallbacks: ParameterCallback[]
  /** iNav named-settings client (present once connected). */
  settingsClient?: SettingsClient | null
  /** True when the connected FC runs iNav (enables the named-settings list). */
  isInav?: boolean
}

/** One iNav setting as a parameter. A text setting carries its text; it has no number. */
export function settingToParam(s: SettingInfo, index: number, count: number): ParameterValue {
  return {
    name: s.name,
    value: typeof s.value === 'number' && Number.isFinite(s.value) ? s.value : 0,
    type: inavTypeToMavType(s.type),
    index,
    count,
    ...(s.type === SettingType.STRING ? { text: s.text ?? '' } : {}),
  }
}

/**
 * Enumerate iNav's full named-settings list (firmware-verified by-index decode),
 * returning a parameter list, or null to fall back to the virtual-param list.
 * Sanity-gated so a wrong decode can never surface garbage: the count must be
 * plausible and a sample of names must be valid iNav identifiers. A link that
 * stops answering rejects with the partial list instead of passing it as whole.
 */
async function tryEnumerateInavSettings(
  client: SettingsClient,
  onParam: (param: ParameterValue) => void,
): Promise<ParameterValue[] | null> {
  let settings: SettingInfo[]
  try {
    let read = 0
    settings = await client.enumerateAllSettings((info) => {
      // The FC never says how many settings it has, so the count stays 0.
      if (VALID_SETTING_NAME.test(info.name)) onParam(settingToParam(info, read++, 0))
    })
  } catch (err) {
    if (err instanceof SettingsListIncompleteError) {
      const { settings: partial } = err
      throw new ParamDownloadIncompleteError(partial.length, 0, partial.map((s, i) => settingToParam(s, i, partial.length)))
    }
    return null
  }
  if (settings.length < 100 || settings.length > 2000) return null
  const sample = settings.slice(0, 25)
  if (!sample.every((s) => VALID_SETTING_NAME.test(s.name))) return null
  return settings.map((s, i) => settingToParam(s, i, settings.length))
}

/**
 * Read every parameter the FC has. A block the FC refuses is one its firmware
 * lacks. A block that got no answer leaves the list incomplete, and it rejects
 * as that: listing it as complete would hide those settings until a reconnect.
 */
export async function mspGetAllParameters(ctx: MspParamContext): Promise<ParameterValue[]> {
  if (!ctx.queue || !ctx.blocks) return []

  // iNav: surface the full named-settings list. Sanity-gated; on any failure
  // this returns null and we fall through to the virtual-param registry.
  if (ctx.isInav && ctx.settingsClient) {
    const named = await tryEnumerateInavSettings(ctx.settingsClient, (param) => {
      for (const cb of ctx.parameterCallbacks) cb(param)
    })
    if (named) {
      ctx.paramNameCache = named.map((p) => p.name)
      return named
    }
  }

  const replies = new Map<number, Uint8Array>()
  for (const cmd of getParamsByReadCmd().keys()) {
    try {
      replies.set(cmd, await ctx.blocks.read(cmd, true))
    } catch (err) {
      if (isMspRefusal(err)) continue
      const partial = buildVirtualParams(replies, ctx.apiMinor)
      throw new ParamDownloadIncompleteError(partial.length, 0, partial)
    }
  }

  const results = buildVirtualParams(replies, ctx.apiMinor)
  ctx.paramNameCache = results.map(p => p.name)
  for (const param of results) {
    for (const cb of ctx.parameterCallbacks) cb(param)
  }
  return results
}

export async function mspGetParameter(ctx: MspParamContext, name: string, opts?: ParameterReadOptions): Promise<ParameterValue> {
  if (!ctx.queue || !ctx.blocks) throw new Error('Not connected')
  const def = VIRTUAL_PARAMS.get(name)
  if (!def) {
    // iNav named setting (lowercase) — read via the settings client. The
    // SETTING_INFO response carries the current value, so one round-trip.
    if (ctx.isInav && ctx.settingsClient) {
      const info = await ctx.settingsClient.getInfo(name)
      return settingToParam({ ...info, name }, info.index, ctx.paramNameCache.length || 1)
    }
    throw new Error(`Unknown parameter: ${name}`)
  }

  const payload = await ctx.blocks.read(def.readCmd, opts?.fresh)
  if (!isReported(def, payload, ctx.apiMinor)) throw new ParamAbsentError(name)

  return {
    name, value: def.decode(payload), type: MAV_TYPE_BY_VIRTUAL_TYPE[def.type],
    index: VIRTUAL_PARAM_NAMES.indexOf(name),
    count: ctx.paramNameCache.length || VIRTUAL_PARAM_NAMES.length,
  }
}

const refused = (message: string, value?: number): CommandResult => ({ success: false, resultCode: -1, message, ...(value !== undefined && { value }) })

export async function mspSetParameter(ctx: MspParamContext, name: string, value: number): Promise<CommandResult> {
  return (await mspSetParameters(ctx, new Map([[name, value]]))).get(name) ?? refused(`${name} was not written`)
}

/**
 * Write parameters and read back what the flight controller kept, with an
 * answer for each name. The ones that share a message go in one write of it.
 */
export async function mspSetParameters(ctx: MspParamContext, values: ReadonlyMap<string, number>): Promise<Map<string, CommandResult>> {
  const results = new Map<string, CommandResult>()
  const { blocks, queue } = ctx
  if (!queue || !blocks) return new Map([...values.keys()].map((name) => [name, NOT_CONNECTED]))
  const messages = new Map<number, BlockEntry[]>()
  for (const [name, value] of values) {
    const def = VIRTUAL_PARAMS.get(name)
    if (!def) {
      results.set(name, await setNamed(ctx, name, value))
    } else if (def.readOnly) {
      results.set(name, refused(`${name} is reported by the flight controller and cannot be written`))
    } else {
      const entries = messages.get(def.readCmd) ?? []
      entries.push({ name, value, def })
      messages.set(def.readCmd, entries)
    }
  }
  // The tuning sliders go first: the board works gains and filters out from
  // them as they arrive, and a gain typed in the same save has to outlast that.
  const order = [...messages].sort(([a], [b]) => Number(b === MSP_SIMPLIFIED_TUNING) - Number(a === MSP_SIMPLIFIED_TUNING))
  for (const [cmd, entries] of order) {
    for (const [name, result] of await writeBlock(queue, blocks, ctx.apiMinor, cmd, entries)) results.set(name, result)
  }
  return results
}

/** An iNav named setting, through the settings client. */
async function setNamed({ isInav, settingsClient }: MspParamContext, name: string, value: number): Promise<CommandResult> {
  if (!isInav || !settingsClient) return refused(`Unknown parameter: ${name}`)
  try {
    await settingsClient.set(name, value)
    return { success: true, resultCode: 0, message: 'OK' }
  } catch (err) {
    return refused(err instanceof ProfileChangedError ? err.message : `Write failed: ${formatErrorMessage(err)}`)
  }
}

interface BlockEntry {
  name: string
  value: number
  def: VirtualParamDef
}

async function writeBlock(queue: MspSerialQueue, blocks: MspBlocks, apiMinor: number, cmd: number, entries: readonly BlockEntry[]): Promise<Map<string, CommandResult>> {
  const results = new Map<string, CommandResult>()
  const fail = (list: readonly BlockEntry[], say: (name: string) => string) => {
    for (const { name } of list) results.set(name, refused(say(name)))
    return results
  }

  const kind = entries.find((e) => e.def.profile)?.def.profile
  // Always start from a fresh read: the write carries the whole config block,
  // so a stale copy would put back values changed elsewhere since.
  let current: Uint8Array
  try {
    if (kind) await blocks.assertProfile(cmd, kind)
    current = await blocks.base(cmd)
  } catch (err) {
    return fail(entries, () => (err instanceof ProfileChangedError ? err.message : `Read failed: ${formatErrorMessage(err)}`))
  }
  const present = entries.filter((e) => isReported(e.def, current, apiMinor))
  const absent = entries.filter((e) => !present.includes(e))
  fail(absent, (name) => `${name} is not reported by this firmware version`)
  if (present.length === 0) return results

  let after: Uint8Array
  try {
    const frames = toWriteFrames(cmd, current, (payload) => present.reduce((next, { def, value }) => def.encode(value, next), payload))
    for (const frame of frames) await queue.send(present[0].def.writeCmd, frame)
  } catch (err) {
    return fail(present, () => `Write failed: ${formatErrorMessage(err)}`)
  }
  // The FC acknowledges a block whatever it does with each field: it clamps
  // some and ignores others it no longer uses. Only a read shows what it kept.
  try {
    after = await blocks.base(cmd)
    blocks.hold(cmd, after)
  } catch (err) {
    return fail(present, (name) => `${name} was sent but could not be read back: ${formatErrorMessage(err)}`)
  }
  for (const { name, value, def } of present) {
    const kept = def.decode(after)
    results.set(name, def.deviceState || kept === Math.round(value)
      ? { success: true, resultCode: 0, message: 'OK', value: def.deviceState ? value : kept }
      : refused(`The flight controller kept ${name} at ${kept}`, kept))
  }
  return results
}

function buildVirtualParams(replies: ReadonlyMap<number, Uint8Array>, apiMinor: number): ParameterValue[] {
  const results: ParameterValue[] = []
  const total = VIRTUAL_PARAM_NAMES.length
  VIRTUAL_PARAM_NAMES.forEach((name, index) => {
    const def = VIRTUAL_PARAMS.get(name)
    const payload = def && replies.get(def.readCmd)
    if (!def || !payload || !isReported(def, payload, apiMinor)) return
    results.push({ name, value: def.decode(payload), type: MAV_TYPE_BY_VIRTUAL_TYPE[def.type], index, count: total })
  })
  return results
}
