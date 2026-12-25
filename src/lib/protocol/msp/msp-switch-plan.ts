/**
 * Which PWM to put on which AUX channel so that chosen mode boxes switch on
 * and others switch off.
 *
 * An MSP flight controller selects modes by AUX position only, and one channel
 * can carry several modes, ARM among them. Raising one mode by writing the
 * middle of its range can therefore raise a second one, and lowering a channel
 * can drop the ARM switch of an aircraft in the air. The plan looks at every
 * distinct position of each channel involved and takes the one that meets the
 * request while changing the least; a request with no such position is
 * refused, never approximated.
 *
 * @module protocol/msp/msp-switch-plan
 */

import type { ModeRange } from './msp-mode-map'

/** Permanent id of the ARM box on Betaflight and iNav. */
export const BOX_ARM = 0

/** Lowest and highest PWM a mode range can be configured against. */
const PWM_FLOOR = 900
const PWM_CEIL = 2100
/** The conventional "switch off" position, preferred wherever it turns nothing on. */
const PWM_LOW = 1000

export interface SwitchRequest {
  /** The box to raise; omitted when boxes are only lowered. */
  on?: number
  /** Boxes that must end up off. */
  off?: readonly number[]
  /** Boxes to lower as well where a channel allows it. */
  preferOff?: readonly number[]
}

export type SwitchPlan =
  | { ok: true; writes: Map<number, number> }
  | { ok: false; reason: string }

/** The boxes `pwm` on AUX `auxIndex` activates. Both firmwares test a range as `[start, end)`. */
export function boxesAt(ranges: readonly ModeRange[], auxIndex: number, pwm: number): Set<number> {
  const boxes = new Set<number>()
  for (const r of ranges) {
    if (r.auxChannel === auxIndex && pwm >= r.rangeStart && pwm < r.rangeEnd) boxes.add(r.boxId)
  }
  return boxes
}

/** One representative PWM for each stretch of the channel that activates a distinct set of boxes. */
function positions(ranges: readonly ModeRange[], auxIndex: number): number[] {
  const edges = new Set([PWM_FLOOR, PWM_CEIL + 1])
  for (const r of ranges) {
    if (r.auxChannel !== auxIndex) continue
    for (const edge of [r.rangeStart, r.rangeEnd]) {
      if (edge > PWM_FLOOR && edge <= PWM_CEIL) edges.add(edge)
    }
  }
  const sorted = [...edges].sort((a, b) => a - b)
  return sorted.slice(0, -1).map((start, i) => {
    const end = sorted[i + 1]
    const low = PWM_LOW >= start && PWM_LOW < end
    return low && boxesAt(ranges, auxIndex, PWM_LOW).size === 0 ? PWM_LOW : Math.floor((start + end) / 2)
  })
}

/** Cost of leaving a box on that the request would rather have off. */
const COST_LEFT_ON = 100

/** The best position of one channel, or null when none meets the request. */
function place(
  ranges: readonly ModeRange[],
  auxIndex: number,
  current: number,
  request: SwitchRequest,
  raise: boolean,
): number | null {
  const now = boxesAt(ranges, auxIndex, current)
  const named = new Set([request.on, ...(request.off ?? []), ...(request.preferOff ?? [])])
  let best: { pwm: number; cost: number } | null = null
  // The present position first: a channel that already fits stays where it is.
  for (const pwm of [current, ...positions(ranges, auxIndex)]) {
    const then = boxesAt(ranges, auxIndex, pwm)
    if (raise && request.on !== undefined && !then.has(request.on)) continue
    if (request.off?.some((box) => box !== request.on && then.has(box))) continue
    // An arm switch nobody asked to move never moves.
    if (!named.has(BOX_ARM) && then.has(BOX_ARM) !== now.has(BOX_ARM)) continue
    let cost = 0
    for (const box of request.preferOff ?? []) if (box !== request.on && then.has(box)) cost += COST_LEFT_ON
    for (const box of new Set([...now, ...then])) if (!named.has(box) && now.has(box) !== then.has(box)) cost++
    if (best === null || cost < best.cost) best = { pwm, cost }
  }
  return best?.pwm ?? null
}

/**
 * The AUX writes that satisfy `request`, given the present position of each
 * channel (`undefined` for a channel past the frame this link carries).
 */
export function planSwitches(
  ranges: readonly ModeRange[],
  valueOf: (auxIndex: number) => number | undefined,
  request: SwitchRequest,
): SwitchPlan {
  const writes = new Map<number, number>()
  let raisedOn: number | null = null
  if (request.on !== undefined) {
    let reason = 'no AUX switch is assigned to that mode'
    for (const { auxChannel } of ranges.filter((r) => r.boxId === request.on)) {
      const current = valueOf(auxChannel)
      if (current === undefined) {
        reason = `AUX${auxChannel + 1} is past the channels this link carries`
        continue
      }
      const pwm = place(ranges, auxChannel, current, request, true)
      if (pwm === null) {
        reason = `no position of AUX${auxChannel + 1} selects only that mode: other modes share its range`
        continue
      }
      writes.set(auxChannel, pwm)
      raisedOn = auxChannel
      break
    }
    if (raisedOn === null) return { ok: false, reason }
  }

  const lowered = new Set([...(request.off ?? []), ...(request.preferOff ?? [])])
  for (const auxIndex of new Set(ranges.filter((r) => lowered.has(r.boxId)).map((r) => r.auxChannel))) {
    if (auxIndex === raisedOn) continue
    const current = valueOf(auxIndex)
    // The flight controller reads a channel no frame carries as 0: every mode on it is off.
    if (current === undefined) continue
    const pwm = place(ranges, auxIndex, current, request, false)
    if (pwm === null) {
      return { ok: false, reason: `AUX${auxIndex + 1} cannot leave a mode that has to be off` }
    }
    writes.set(auxIndex, pwm)
  }
  return { ok: true, writes }
}
