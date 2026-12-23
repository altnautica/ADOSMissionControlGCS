/**
 * Betaflight's PID and rate profiles: which are in use, switching, their names
 * and copying one over another. The writers change the board's RAM only.
 *
 * @module protocol/msp-adapter/bf-profiles
 */

import type { CommandResult } from '../types'
import type { BfProfileKind, BfProfiles } from '../types/betaflight'
import { MSP, MSP2, MSP2_TEXT_TYPE } from '../msp/msp-constants'
import { decodeMspStatusEx } from '../msp/msp-decoders-status'
import { isMspRefusal, type MspSerialQueue } from '../msp/msp-serial-queue'

const OK: CommandResult = { success: true, resultCode: 0, message: 'OK' }

/** Betaflight CONTROL_RATE_PROFILE_COUNT; the status frame does not carry it. */
const RATE_PROFILES = 4
/** MSP_SELECT_SETTING: this bit makes the index a rate profile. */
const RATE_PROFILE_MASK = 0x80
/** MSP_COPY_PROFILE's first byte. */
const COPY_KIND: Record<BfProfileKind, number> = { pid: 0, rate: 1 }
const NAME_TYPE: Record<BfProfileKind, number> = { pid: MSP2_TEXT_TYPE.PID_PROFILE_NAME, rate: MSP2_TEXT_TYPE.RATE_PROFILE_NAME }

export async function bfGetProfiles(queue: MspSerialQueue): Promise<BfProfiles> {
  const { payload } = await queue.send(MSP.MSP_STATUS_EX)
  const status = decodeMspStatusEx(new DataView(payload.buffer, payload.byteOffset, payload.byteLength))
  return { pid: status.currentProfile, pidCount: status.profileCount, rate: status.rateProfile, rateCount: RATE_PROFILES }
}

/** The FC answers either way but ignores a PID profile switch while armed, so the result is read back. */
export async function bfSelectProfile(queue: MspSerialQueue, kind: BfProfileKind, index: number): Promise<CommandResult> {
  await queue.send(MSP.MSP_SELECT_SETTING, new Uint8Array([kind === 'rate' ? index | RATE_PROFILE_MASK : index]))
  const now = await bfGetProfiles(queue)
  return now[kind] === index ? OK : { success: false, resultCode: -1, message: `The flight controller stayed on profile ${now[kind] + 1}` }
}

/** The name of the profile in use; null on firmware that does not name profiles. */
export async function bfGetProfileName(queue: MspSerialQueue, kind: BfProfileKind): Promise<string | null> {
  try {
    // The answer repeats the type, then the length and the characters.
    const { payload } = await queue.send(MSP2.MSP2_GET_TEXT, Uint8Array.of(NAME_TYPE[kind]))
    return new TextDecoder().decode(payload.subarray(2, 2 + (payload[1] ?? 0)))
  } catch (err) {
    if (isMspRefusal(err)) return null
    throw err
  }
}

export async function bfSetProfileName(queue: MspSerialQueue, kind: BfProfileKind, name: string): Promise<CommandResult> {
  const text = new TextEncoder().encode(name)
  await queue.send(MSP2.MSP2_SET_TEXT, Uint8Array.of(NAME_TYPE[kind], text.length, ...text))
  const kept = await bfGetProfileName(queue, kind)
  return kept === name ? OK : { success: false, resultCode: -1, message: `The flight controller kept the name "${kept ?? ''}"` }
}

export async function bfCopyProfile(queue: MspSerialQueue, kind: BfProfileKind, from: number, to: number): Promise<CommandResult> {
  await queue.send(MSP.MSP_COPY_PROFILE, Uint8Array.of(COPY_KIND[kind], to, from))
  return OK
}
