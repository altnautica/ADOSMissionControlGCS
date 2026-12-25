/**
 * What an MSP command works with, and the answers every command shares.
 *
 * @module protocol/msp-adapter/command-context
 */

import type { CommandResult, FirmwareType, UnifiedFlightMode } from '../types'
import type { MspSerialQueue } from '../msp/msp-serial-queue'
import type { ModeRange } from '../msp/msp-mode-map'
import type { MspRcOverride } from '../msp/msp-rc-override'

export const NOT_SUPPORTED: CommandResult = {
  success: false, resultCode: -1, message: 'Not supported by MSP firmware',
}

export const NOT_CONNECTED: CommandResult = {
  success: false, resultCode: -1, message: 'Not connected',
}

export const NO_RC_OVERRIDE: CommandResult = {
  success: false, resultCode: -1, message: 'RC override is not available on this link',
}

/** A newer command took over before this one was answered; the wording is shared with the MAVLink queue. */
export const SUPERSEDED: CommandResult = { success: false, resultCode: -1, message: 'superseded' }

export function failed(message: string): CommandResult {
  return { success: false, resultCode: -1, message }
}

export function sleep(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  setTimeout(resolve, ms)
  return promise
}

/** What MSP_STATUS_EX last said. */
export interface MspFlightStatus {
  mode: UnifiedFlightMode
  /** Status frames decoded so far, so a caller can tell a fresh one from the last. */
  count: number
}

export interface MspCommandContext {
  queue: MspSerialQueue | null
  modeRanges: ModeRange[]
  /** Owns every `MSP_SET_RAW_RC` frame on this link. Null before connect. */
  rc: MspRcOverride | null
  /**
   * Which MSP firmware answered the handshake. Navigation modes exist only on
   * iNav, and their box ids differ from Betaflight's, so a command that drives
   * one has to know which firmware it is talking to.
   */
  firmwareType?: FirmwareType
  /**
   * Last armed flag decoded from MSP_STATUS_EX. MSP has no arm query, so this
   * is the only arm state the link has; safety gates read it from here.
   */
  isArmed?: () => boolean
  /** The last status decoded from the link; null before the first one. */
  status?: () => MspFlightStatus | null
}
