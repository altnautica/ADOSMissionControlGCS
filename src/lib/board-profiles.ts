/**
 * Board profiles with timer group definitions for output protocol conflict detection.
 *
 * On STM32-based flight controllers, PWM/DShot outputs are driven by hardware timers.
 * All outputs sharing a timer group MUST use the same protocol (all PWM or all DShot).
 * Mixing protocols within a group causes ArduPilot to disable the minority outputs,
 * triggering "SERVOx_FUNCTION on disabled channel" PreArm failures.
 *
 * Board data lives in src/lib/boards/ardupilot-boards.ts.
 *
 * @license GPL-3.0-only
 */

import { ARDUPILOT_BOARDS, findArduPilotBoard } from './boards/ardupilot-boards'
import type { ArduPilotBoardEntry } from './boards/ardupilot-boards'
import type { SelectOptionGroup } from "@/lib/types"
import type { VehicleClass } from "@/lib/protocol/types"

// ── Types ────────────────────────────────────────────────────

export interface BoardProfile {
  name: string
  vendor: string
  /** AP_FW_BOARD_ID values from AUTOPILOT_VERSION.board_version */
  boardIds: number[]
  outputCount: number
  /** Timer groups — each sub-array lists output numbers (1-based) sharing a timer */
  timerGroups: number[][]
  /** Notes for specific outputs (e.g. solder pads, LED pads) */
  outputNotes: Record<number, string>
  /** Per-group protocol support */
  protocols: ('PWM' | 'DShot' | 'Both')[]
  /** Whether this board has verified timer group data */
  hasTimerData: boolean
}

// ── Motor outputs ────────────────────────────────────────────

/** Motor function IDs: Motor1-Motor8 (33-40), Motor9-Motor12 (82-85) */
export const MOTOR_FUNCTION_IDS = new Set([33, 34, 35, 36, 37, 38, 39, 40, 82, 83, 84, 85])
/** What drives a rover: Throttle, ThrottleLeft, ThrottleRight. */
const ROVER_THROTTLES = new Set([70, 73, 74])

/** The MOT_PWM_TYPE values that are DShot. ArduRover has one more brushed type before them. */
const DSHOT_TYPES = { from: 4, to: 7 } as const
const ROVER_DSHOT_TYPES = { from: 5, to: 8 } as const

/** True for an output that sends DShot: one that drives a motor, while the motor signal type is DShot. */
function sendsDShot(fn: number, motPwmType: number, vehicleClass: VehicleClass | undefined): boolean {
  const rover = vehicleClass === 'rover'
  const { from, to } = rover ? ROVER_DSHOT_TYPES : DSHOT_TYPES
  if (motPwmType < from || motPwmType > to) return false
  return MOTOR_FUNCTION_IDS.has(fn) || (rover && ROVER_THROTTLES.has(fn))
}

// ── Convert registry entries to board profiles ──────────────

function entryToProfile(entry: ArduPilotBoardEntry): BoardProfile {
  const hasTimer = !!entry.timerGroups && entry.timerGroups.length > 0
  return {
    name: entry.displayName,
    vendor: entry.vendor,
    boardIds: entry.boardIds,
    outputCount: entry.outputCount ?? 0,
    timerGroups: entry.timerGroups ?? [],
    outputNotes: entry.outputNotes ?? {},
    protocols: entry.protocols ?? [],
    hasTimerData: hasTimer,
  }
}

/** All board profiles built from the local board registry. */
export const BOARD_PROFILES: BoardProfile[] = ARDUPILOT_BOARDS.map(entryToProfile)

/** Fallback profile when no board is detected */
export const UNKNOWN_BOARD: BoardProfile = {
  name: 'Unknown Board',
  vendor: 'Unknown',
  boardIds: [],
  outputCount: 16,
  timerGroups: [],
  outputNotes: {},
  protocols: [],
  hasTimerData: false,
}

// ── Detection & Lookup ───────────────────────────────────────

/**
 * Find a board profile by AP_FW_BOARD_ID (decoded from AUTOPILOT_VERSION
 * board_version). Returns UNKNOWN_BOARD if no match found.
 */
export function detectBoardProfile(boardId: number): BoardProfile {
  const entry = findArduPilotBoard(boardId)
  if (entry) return entryToProfile(entry)
  return UNKNOWN_BOARD
}

/**
 * Get the board profile list for manual selection UI, grouped by vendor.
 */
export function getBoardProfileListGrouped(): SelectOptionGroup[] {
  const grouped = new Map<string, BoardProfile[]>()

  for (const profile of BOARD_PROFILES) {
    // Only show boards with timer data in the timer group selector
    if (!profile.hasTimerData) continue
    const list = grouped.get(profile.vendor) ?? []
    list.push(profile)
    grouped.set(profile.vendor, list)
  }

  const groups: SelectOptionGroup[] = []
  const sortedVendors = Array.from(grouped.keys()).sort()

  for (const vendor of sortedVendors) {
    const boards = grouped.get(vendor) ?? []
    groups.push({
      label: vendor,
      options: boards.map((b) => ({
        value: b.name,
        label: b.name,
        description: b.hasTimerData
          ? `${b.outputCount} outputs, ${b.timerGroups.length} timer groups`
          : 'No timer data',
      })),
    })
  }

  return groups
}

/**
 * Find a board profile by name (for manual selection).
 */
export function getBoardProfileByName(name: string): BoardProfile {
  return BOARD_PROFILES.find((b) => b.name === name) ?? UNKNOWN_BOARD
}

// ── Conflict Detection ───────────────────────────────────────

export interface TimerGroupConflict {
  /** Timer group index (0-based) */
  groupIndex: number
  /** Output numbers in this group (1-based) */
  outputs: number[]
  /** Outputs running DShot (motors while the motor signal type is DShot) */
  dshotOutputs: number[]
  /** Outputs running PWM (non-motor, non-disabled, non-GPIO functions) */
  pwmOutputs: number[]
  /** Outputs that are disabled due to the conflict */
  disabledOutputs: number[]
}

/**
 * Detect timer group protocol conflicts.
 *
 * A conflict exists when a timer group contains both DShot motor outputs
 * and PWM servo outputs. ArduPilot disables the minority protocol outputs.
 *
 * @param board - Board profile with timer group layout
 * @param functions - Map of output number (1-based) to SERVOx_FUNCTION value
 * @param motPwmType - Value of the MOT_PWM_TYPE parameter
 * @param vehicleClass - Vehicles number the signal types differently
 */
export function detectTimerGroupConflicts(
  board: BoardProfile,
  functions: Map<number, number>,
  motPwmType: number,
  vehicleClass: VehicleClass | undefined,
): TimerGroupConflict[] {
  if (board.timerGroups.length === 0) return []

  const conflicts: TimerGroupConflict[] = []

  for (let gi = 0; gi < board.timerGroups.length; gi++) {
    const group = board.timerGroups[gi]
    const dshotOutputs: number[] = []
    const pwmOutputs: number[] = []

    for (const output of group) {
      const fn = functions.get(output) ?? 0
      if (fn === 0 || fn === -1) continue // Disabled or GPIO — no conflict contribution

      if (sendsDShot(fn, motPwmType, vehicleClass)) {
        dshotOutputs.push(output)
      } else if (fn > 0) {
        pwmOutputs.push(output)
      }
    }

    // Conflict: group has BOTH DShot and PWM outputs
    if (dshotOutputs.length > 0 && pwmOutputs.length > 0) {
      // ArduPilot disables the PWM outputs when DShot is the dominant protocol
      conflicts.push({
        groupIndex: gi,
        outputs: group,
        dshotOutputs,
        pwmOutputs,
        disabledOutputs: pwmOutputs, // PWM outputs get disabled in a DShot group
      })
    }
  }

  return conflicts
}

/**
 * Get the protocol type for a specific output.
 */
export function getOutputProtocol(
  fn: number,
  motPwmType: number,
  vehicleClass: VehicleClass | undefined,
): 'DShot' | 'PWM' | 'Disabled' | 'GPIO' {
  if (fn === -1) return 'GPIO'
  if (fn === 0) return 'Disabled'
  if (sendsDShot(fn, motPwmType, vehicleClass)) return 'DShot'
  return 'PWM'
}

/**
 * Find which timer group an output belongs to.
 * Returns -1 if output is not in any group.
 */
export function getTimerGroupForOutput(board: BoardProfile, output: number): number {
  return board.timerGroups.findIndex((group) => group.includes(output))
}
