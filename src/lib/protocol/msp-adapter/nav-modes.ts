/**
 * MSP adapter: iNav navigation commands.
 *
 * iNav selects a navigation mode by AUX position: there is no direct set. When
 * several are on it flies the highest in its own order, so a command raises
 * its own switch and lowers the others in the same frame, then reads the
 * flying mode back from the status. A raised switch is a request the flight
 * controller may ignore (no GPS fix, no mission), and reporting the write as
 * the outcome would tell the operator an aircraft stopped that is still flying
 * its mission.
 *
 * @module protocol/msp-adapter/nav-modes
 */

import type { CommandResult, UnifiedFlightMode } from '../types'
import { MODE_TO_INAV_BOX, INAV_BOX_LABELS } from '../firmware/inav'
import { findModeRange } from '../msp/msp-mode-map'
import type { MspRcOverride, SavedSwitches } from '../msp/msp-rc-override'
import { failed, NOT_CONNECTED, NOT_SUPPORTED, NO_RC_OVERRIDE, sleep, SUPERSEDED, type MspCommandContext } from './command-context'

const NAV_LAUNCH = 36
/**
 * iNav's navigation boxes in the order it obeys them: launch, return home,
 * waypoint mission, position hold, cruise, course hold, altitude hold.
 */
const INAV_NAV_BOXES: readonly number[] = [NAV_LAUNCH, 10, 28, 11, 53, 45, 3]

/** Navigation switches that keep iNav from arming. Launch is raised before arming on purpose. */
export const INAV_NAV_BOXES_BLOCKING_ARM: readonly number[] = INAV_NAV_BOXES.filter((box) => box !== NAV_LAUNCH)

/** How long the mode has to show up in the status after its switch went up. */
const MODE_VERIFY_MS = 2000
const MODE_VERIFY_POLL_MS = 100

/**
 * Raise the switch of an iNav navigation mode and wait for the aircraft to
 * report flying it.
 *
 * Both refusals are specific. A firmware without navigation modes says so, and
 * an aircraft that simply has no switch assigned to that mode names the mode,
 * because the operator's fix is to assign it in the modes tab.
 */
async function activateNavMode(
  ctx: MspCommandContext,
  mode: UnifiedFlightMode,
  action: string,
): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (ctx.firmwareType !== 'inav') return failed(`${action} is not available: this firmware has no navigation modes`)
  const boxId = MODE_TO_INAV_BOX[mode]
  if (boxId === undefined) return failed(`${action} is not available: iNav has no mode for it`)
  const { rc } = ctx
  if (rc && !rc.hasModeRanges) return failed(`${action} is not available: ${rc.blockedReason}`)
  const label = INAV_BOX_LABELS[boxId] ?? mode
  if (!findModeRange(ctx.modeRanges, boxId)) {
    return failed(`${action} is not available: no AUX switch is assigned to ${label} on this aircraft. Assign one in the modes tab, then retry.`)
  }
  if (!rc) return NO_RC_OVERRIDE

  const before = rc.saveSwitches()
  const seen = ctx.status?.()?.count ?? 0
  const rank = INAV_NAV_BOXES.indexOf(boxId)
  const raised = rc.setSwitches(
    { on: boxId, off: INAV_NAV_BOXES.slice(0, rank), preferOff: INAV_NAV_BOXES.slice(rank + 1) },
    mode === 'POSHOLD' ? 'altitude' : 'automatic',
  )
  if (!raised.ok) return failed(`${action} refused: ${raised.reason}`)
  if (boxId === NAV_LAUNCH && ctx.isArmed?.() === false) {
    return { success: true, resultCode: 0, message: `${label} is set and takes effect when the aircraft arms` }
  }
  return confirmMode(ctx, rc, mode, action, label, seen, before)
}

async function confirmMode(
  ctx: MspCommandContext,
  rc: MspRcOverride,
  mode: UnifiedFlightMode,
  action: string,
  label: string,
  seen: number,
  before: SavedSwitches,
): Promise<CommandResult> {
  const command = rc.commandCount
  const deadline = Date.now() + MODE_VERIFY_MS
  for (;;) {
    const status = ctx.status?.() ?? null
    const fresh = status !== null && status.count > seen
    if (fresh && status.mode === mode) return { success: true, resultCode: 0, message: `${label} is flying` }
    if (rc.commandCount !== command) return SUPERSEDED
    if (Date.now() >= deadline) {
      if (!fresh) {
        // Nothing says it failed, and taking the switch back could undo it.
        return failed(`${action} is not confirmed: no status from the flight controller. The ${label} switch stays on.`)
      }
      rc.restoreSwitches(before)
      return failed(`${action} did not engage: the aircraft reports ${status.mode}, not ${label}. The switches are back where they were.`)
    }
    await sleep(MODE_VERIFY_POLL_MS)
  }
}

export async function mspReturnToLaunch(ctx: MspCommandContext): Promise<CommandResult> {
  return activateNavMode(ctx, 'RTL', 'Return to home')
}

export async function mspLand(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (ctx.firmwareType !== 'inav') return NOT_SUPPORTED
  // iNav has no standalone land box: the landing is the last leg of NAV RTH.
  // Quietly returning home under a "land" command would fly the aircraft
  // somewhere the operator did not ask for, so this refuses and says why.
  return {
    success: false, resultCode: -1,
    message: 'Land is not available: iNav has no separate landing mode. Use return to home, which lands at the home point.',
  }
}

export async function mspTakeoff(ctx: MspCommandContext, _alt?: number): Promise<CommandResult> {
  return activateNavMode(ctx, 'TAKEOFF', 'Takeoff')
}

export async function mspGuidedGoto(
  ctx: MspCommandContext,
  _lat?: number,
  _lon?: number,
  _alt?: number,
): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (ctx.firmwareType !== 'inav') return NOT_SUPPORTED
  // A mode range switches a mode on; it cannot carry a coordinate. iNav takes
  // a target position only as an uploaded waypoint mission.
  return {
    success: false, resultCode: -1,
    message: 'Fly-to is not available: iNav takes a target position as an uploaded waypoint mission, not as a single command.',
  }
}

export async function mspPauseMission(ctx: MspCommandContext): Promise<CommandResult> {
  // Leaving the waypoint mode for position hold is how a mission is paused on
  // iNav; the mission resumes when waypoint mode is selected again.
  return activateNavMode(ctx, 'POSHOLD', 'Pause')
}

export async function mspResumeMission(ctx: MspCommandContext): Promise<CommandResult> {
  return activateNavMode(ctx, 'MISSION', 'Resume')
}
