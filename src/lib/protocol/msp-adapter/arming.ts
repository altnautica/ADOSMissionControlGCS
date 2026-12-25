/**
 * MSP adapter: arm, disarm, motor cut and the pre-arm verdict.
 *
 * @module protocol/msp-adapter/arming
 */

import type { CommandResult } from '../types'
import { formatErrorMessage } from '@/lib/utils'
import { MSP } from '../msp/msp-constants'
import { INAV_MSP } from '../msp/decoders/inav/constants'
import { decodeMspINavStatus } from '../msp/decoders/inav/nav'
import { decodeMspStatusEx } from '../msp/msp-decoders-status'
import { decodeArmingFlags, type DecodeArmingFlagsResult } from '../msp/inav-arming-flags'
import { decodeBetaflightArmingFlags } from '../msp/betaflight-arming-flags'
import { findModeRange } from '../msp/msp-mode-map'
import { BOX_ARM } from '../msp/msp-switch-plan'
import { INAV_NAV_BOXES_BLOCKING_ARM } from './nav-modes'
import { failed, NOT_CONNECTED, NO_RC_OVERRIDE, sleep, SUPERSEDED, type MspCommandContext } from './command-context'

/** How long an arm command has to show up as armed in MSP status. */
const ARM_VERIFY_MS = 2000
/** Spacing of the armed-flag checks inside that window. */
const ARM_VERIFY_POLL_MS = 100
/**
 * How long the resting picture is on the wire before the ARM switch goes up.
 * The firmware counts the receiver as recovered only after 0.5 s (Betaflight)
 * to 0.7 s (iNav) of frames, and an ARM switch that is already on by then is
 * refused until it has been off again.
 */
const ARM_RX_SETTLE_MS = 1500

/**
 * Arm by moving the ARM switch range's AUX channel, then wait for the FC's
 * status to report armed. Moving the switch is only a request: a failed
 * pre-arm check leaves the craft disarmed, so success means the status
 * showed armed within ARM_VERIFY_MS, and a refusal names the FC's arming
 * blockers. A refused arm lowers the switch again: left up, the craft would
 * arm by itself the moment the blocker cleared. With no ARM range configured,
 * MSP has no way to arm at all.
 */
export async function mspArm(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  const { rc } = ctx
  if (rc && !rc.hasModeRanges) return failed(`Arm failed: ${rc.blockedReason}`)
  const armRange = findModeRange(ctx.modeRanges, BOX_ARM)
  if (!armRange) {
    return failed('Arm failed: no ARM switch range is configured. Assign ARM to an AUX range in the modes tab.')
  }
  if (!rc) return NO_RC_OVERRIDE
  // Resting the switches below would disarm an aircraft that is flying.
  if (ctx.isArmed?.()) return { success: true, resultCode: 0, message: 'Already armed' }
  const possible = rc.checkSwitches({ on: BOX_ARM })
  if (!possible.ok) return failed(`Arm failed: ${possible.reason}`)

  // Arming is the operator asking to fly, so it is the one command that
  // releases a latched motor cut. Nothing else clears the latch.
  const rest = rc.restForArming(ctx.firmwareType === 'inav' ? [BOX_ARM, ...INAV_NAV_BOXES_BLOCKING_ARM] : [BOX_ARM])
  if (!rest.ok) return failed(`Arm failed: ${rest.reason}`)
  const command = rc.commandCount
  while (rc.steadyMs < ARM_RX_SETTLE_MS) {
    await sleep(ARM_VERIFY_POLL_MS)
    if (rc.commandCount !== command) return SUPERSEDED
    if (!rc.isHolding) return failed('Arm failed: the RC override stopped')
  }

  const raised = rc.setSwitches({ on: BOX_ARM })
  if (!raised.ok) return failed(`Arm failed: ${raised.reason}`)
  const deadline = Date.now() + ARM_VERIFY_MS
  while (!ctx.isArmed?.()) {
    // A disarm or a motor cut took the switch down.
    if (!rc.holdsBox(BOX_ARM)) return SUPERSEDED
    if (Date.now() >= deadline) {
      rc.setSwitches({ off: [BOX_ARM] })
      const verdict = await mspDoPreArmCheck(ctx)
      const why = verdict.success ? 'the flight controller reports no arming blocker' : verdict.message
      return failed(`Arm failed: not armed within ${ARM_VERIFY_MS / 1000} s (${why})`)
    }
    await sleep(ARM_VERIFY_POLL_MS)
  }
  return { success: true, resultCode: 0, message: 'Armed' }
}

export async function mspDisarm(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  const armRange = findModeRange(ctx.modeRanges, BOX_ARM)
  if (!armRange) {
    try {
      const payload = new Uint8Array(1)
      payload[0] = 1
      await ctx.queue.send(MSP.MSP_ARMING_DISABLE, payload)
      return { success: true, resultCode: 0, message: 'Disarmed via MSP' }
    } catch (err) {
      return { success: false, resultCode: -1, message: `Disarm failed: ${formatErrorMessage(err)}` }
    }
  }
  if (!ctx.rc) return NO_RC_OVERRIDE
  // Drive the arm channel to the value the model proved sits outside every
  // range configured on it, rather than assuming a literal 1000 is low enough.
  const idle = ctx.rc.idleValueFor(armRange.auxChannel)
  if (idle == null) {
    return {
      success: false, resultCode: -1,
      message: `Disarm failed: no value on AUX${armRange.auxChannel + 1} leaves the arm range`,
    }
  }
  const lowered = ctx.rc.setAux(armRange.auxChannel, idle)
  return lowered.ok
    ? { success: true, resultCode: 0, message: `AUX${armRange.auxChannel + 1} set to ${idle}` }
    : failed(`Disarm failed: ${lowered.reason}`)
}

/**
 * Cut the motors and hold the cut. A single low-throttle frame lasts exactly
 * one frame, so the override latches and re-emits it; only arming releases it.
 */
export async function mspKillSwitch(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (!ctx.rc) return NO_RC_OVERRIDE
  const cut = ctx.rc.engageCut()
  if (!cut.ok) {
    return { success: false, resultCode: -1, message: `Motor cut refused: ${cut.reason}` }
  }
  return { success: true, resultCode: 0, message: 'Motor cut latched — held until the aircraft is armed again' }
}

/**
 * MSP has no pre-arm command: the FC's arming-disable word is the verdict, so
 * `success` here means no blocker is set, and a refusal names every blocker.
 *
 * Betaflight writes that word in MSP_STATUS_EX after the variable-length
 * flight-mode-flags block. iNav's MSP_STATUS_EX carries only the low 16 bits of
 * its arming flags, so the full 32-bit word is read from MSP2_INAV_STATUS.
 */
export async function mspDoPreArmCheck(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  const invalid: CommandResult = { success: false, resultCode: -1, message: 'Invalid status response' }
  try {
    let decoded: DecodeArmingFlagsResult
    if (ctx.firmwareType === 'inav') {
      const { payload } = await ctx.queue.send(INAV_MSP.MSP2_INAV_STATUS)
      if (payload.length < 13) return invalid
      const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
      decoded = decodeArmingFlags(decodeMspINavStatus(dv).armingFlags)
    } else if (ctx.firmwareType === 'betaflight') {
      const { payload } = await ctx.queue.send(MSP.MSP_STATUS_EX)
      // Arming flags follow the extra flight-mode bytes (count at 15) and a
      // one-byte flag count.
      if (payload.length < 16 || payload.length < 16 + payload[15] + 5) return invalid
      const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
      const status = decodeMspStatusEx(dv)
      decoded = decodeBetaflightArmingFlags(status.armDisableFlags, status.armDisableCount)
    } else {
      return { success: false, resultCode: -1, message: 'This firmware reports no arming status over MSP' }
    }
    if (decoded.okToArm) return { success: true, resultCode: 0, message: 'Pre-arm checks passed' }
    return { success: false, resultCode: -1, message: `Arming blocked: ${decoded.blockers.join(', ')}` }
  } catch (err) {
    return { success: false, resultCode: -1, message: `Pre-arm check failed: ${formatErrorMessage(err)}` }
  }
}
