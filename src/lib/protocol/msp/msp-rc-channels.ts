/**
 * RC channel state for an MSP link.
 *
 * `MSP_SET_RAW_RC` is not a message, it is a picture of every RC channel at
 * once. A sender that builds a fresh frame of literals for each command has no
 * idea what it is writing into the channels it did not mean to touch, and the
 * flight controller obeys all of them equally: the AUX channels carry the arm
 * switch and every mode switch. This model owns that picture — current value
 * per channel, how many channels the frame carries, and which PWM values on
 * which AUX channel activate a configured mode — so no caller has to guess.
 *
 * Two invariants the model exists to hold:
 *
 * 1. Throttle idles at {@link RC_MIN}. Center is half throttle on an MSP
 *    flight controller, so a frame that has not been given a live stick value
 *    must never carry 1500 in the throttle slot.
 * 2. An AUX channel the caller did not write carries a value proven to be
 *    outside every mode range configured on it. A resting value that happens
 *    to fall inside the arm range arms the aircraft.
 *
 * @module protocol/msp/msp-rc-channels
 */

import type { ModeRange } from './msp-mode-map'
import { BOX_ARM, boxesAt, planSwitches, type SwitchPlan, type SwitchRequest } from './msp-switch-plan'

/** Low rail. Throttle idle and the conventional "switch off" AUX value. */
export const RC_MIN = 1000
/** Stick center for roll, pitch, and yaw. */
export const RC_MID = 1500
/** High rail. */
export const RC_MAX = 2000
/** Lowest PWM a mode range can be configured against. */
export const RC_FLOOR = 900
/** Highest PWM a mode range can be configured against. */
export const RC_CEIL = 2100
/**
 * Throttle value for a motor cut. Below `rx_min_usec` on both Betaflight and
 * iNav, so it reads as an out-of-range channel rather than a low stick.
 */
export const RC_THROTTLE_CUT = 885

export const CH_ROLL = 0
export const CH_PITCH = 1
export const CH_THROTTLE = 2
export const CH_YAW = 3
/** RC channel index of AUX1. The first four channels are the sticks. */
export const FIRST_AUX_CHANNEL = 4
/** Both Betaflight and iNav reject an `MSP_SET_RAW_RC` frame wider than this. */
export const MAX_RC_CHANNELS = 18
/** Narrowest frame we emit, so a stock four-AUX setup is always covered. */
export const MIN_RC_CHANNELS = 8

/** An AUX channel whose resting value cannot be placed outside its mode ranges. */
export interface UnsafeAuxChannel {
  auxIndex: number
  channel: number
  reason: string
}

/** Outcome of a write the model may refuse. */
export type RcWriteResult = { ok: true } | { ok: false; reason: string }

function clampPwm(pwm: number): number {
  return Math.max(RC_FLOOR, Math.min(RC_CEIL, Math.round(pwm)))
}

/** Map a -1..1 stick axis onto the 1000..2000 PWM band, center at 1500. */
export function bipolarToPwm(value: number): number {
  const v = Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0))
  return Math.round(RC_MID + v * (RC_MAX - RC_MID))
}

/** Map a 0..1 throttle axis onto the 1000..2000 PWM band, idle at 1000. */
export function throttleToPwm(value: number): number {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  return Math.round(RC_MIN + v * (RC_MAX - RC_MIN))
}

export class MspRcChannels {
  private ranges: readonly ModeRange[] = []
  private readonly values: number[] = []
  /** Resting value per AUX index, proven outside every range on that channel. */
  private auxIdle: Array<number | null> = []
  private cut = false

  constructor(modeRanges: readonly ModeRange[]) {
    this.setRanges(modeRanges)
    this.reset()
  }

  /**
   * Take the mode ranges the flight controller now holds. A switch at rest
   * moves to the new resting value; a switch that holds a mode keeps holding
   * that mode, and returns to rest when the new ranges cannot do so.
   *
   * The frame only ever widens: a flight controller keeps the last value it
   * saw, or zero, for a channel beyond the frame, so one that narrows would
   * take a switch out of our hands.
   */
  setRanges(modeRanges: readonly ModeRange[]): void {
    const before = this.ranges
    this.ranges = modeRanges.slice()
    let widest = Math.max(MIN_RC_CHANNELS, this.values.length)
    for (const r of this.ranges) widest = Math.max(widest, FIRST_AUX_CHANNEL + r.auxChannel + 1)
    const count = Math.min(widest, MAX_RC_CHANNELS)

    this.auxIdle = Array.from({ length: count - FIRST_AUX_CHANNEL }, (_, aux) => this.computeAuxIdle(aux))
    this.auxIdle.forEach((idle, aux) => {
      const channel = FIRST_AUX_CHANNEL + aux
      const value = this.values[channel]
      const held = value === undefined ? new Set<number>() : boxesAt(before, aux, value)
      this.values[channel] = held.size === 0 ? idle ?? RC_MIN : this.rehold(aux, value, held, idle ?? RC_MIN)
    })
  }

  /** The value that keeps `held` switched on under the present ranges, else `idle`. */
  private rehold(aux: number, value: number, held: ReadonlySet<number>, idle: number): number {
    const candidates = [value, ...this.ranges
      .filter((r) => r.auxChannel === aux && held.has(r.boxId))
      .map((r) => Math.floor((r.rangeStart + r.rangeEnd) / 2))]
    const same = candidates.find((pwm) => {
      const then = boxesAt(this.ranges, aux, pwm)
      return then.size === held.size && [...held].every((box) => then.has(box))
    })
    if (same !== undefined) return same
    // An aircraft in the air keeps its arm switch even when another mode joined the channel.
    return held.has(BOX_ARM) && boxesAt(this.ranges, aux, value).has(BOX_ARM) ? value : idle
  }

  get channelCount(): number { return this.values.length }
  get isCut(): boolean { return this.cut }

  /** The current PWM on an RC channel index, or undefined past the frame width. */
  channelValue(channel: number): number | undefined {
    return this.values[channel]
  }

  /**
   * AUX channels the model cannot rest safely, because their configured mode
   * ranges leave no PWM value that activates nothing. A caller that finds this
   * non-empty must not transmit: every frame it sends would hold a mode on.
   */
  unsafeAux(): UnsafeAuxChannel[] {
    const out: UnsafeAuxChannel[] = []
    for (let aux = 0; aux < this.auxIdle.length; aux++) {
      if (this.auxIdle[aux] !== null) continue
      out.push({
        auxIndex: aux,
        channel: FIRST_AUX_CHANNEL + aux,
        reason: `AUX${aux + 1} mode ranges cover the whole ${RC_FLOOR}-${RC_CEIL} band, so no resting value leaves every mode off`,
      })
    }
    return out
  }

  /** Centred sticks and idle throttle; the AUX channels stay where they are. */
  restSticks(): void {
    this.values[CH_ROLL] = RC_MID
    this.values[CH_PITCH] = RC_MID
    this.values[CH_YAW] = RC_MID
    this.values[CH_THROTTLE] = RC_MIN
  }

  /** Sticks to their rest position and every AUX to its proven-idle value. */
  reset(): void {
    this.restSticks()
    for (let aux = 0; aux < this.auxIdle.length; aux++) {
      this.values[FIRST_AUX_CHANNEL + aux] = this.auxIdle[aux] ?? RC_MIN
    }
  }

  /**
   * Write a live stick frame. Roll, pitch, and yaw are -1..1; throttle is
   * 0..1 with 0 as idle. Refused while the cut is latched — a latched cut owns
   * the throttle until it is released.
   */
  setSticks(roll: number, pitch: number, throttle: number, yaw: number): RcWriteResult {
    if (this.cut) return { ok: false, reason: 'motor cut is latched' }
    this.values[CH_ROLL] = bipolarToPwm(roll)
    this.values[CH_PITCH] = bipolarToPwm(pitch)
    this.values[CH_YAW] = bipolarToPwm(yaw)
    this.values[CH_THROTTLE] = throttleToPwm(throttle)
    return { ok: true }
  }

  /** Centre roll, pitch and yaw, leaving the throttle. Refused while the cut is latched. */
  centreSticks(): RcWriteResult {
    if (this.cut) return { ok: false, reason: 'motor cut is latched' }
    this.values[CH_ROLL] = RC_MID
    this.values[CH_PITCH] = RC_MID
    this.values[CH_YAW] = RC_MID
    return { ok: true }
  }

  /**
   * Write one AUX channel. `auxIndex` is 0-based (0 is AUX1), matching the
   * `auxChannel` field of a mode range. Refused rather than silently dropped
   * when the channel is outside the frame, and refused while the cut is
   * latched for any value that would turn a mode on.
   */
  setAux(auxIndex: number, pwm: number): RcWriteResult {
    const channel = FIRST_AUX_CHANNEL + auxIndex
    if (!Number.isInteger(auxIndex) || auxIndex < 0) {
      return { ok: false, reason: `AUX index ${auxIndex} is not a channel` }
    }
    if (channel >= this.channelCount) {
      return {
        ok: false,
        reason: `AUX${auxIndex + 1} is channel ${channel + 1}, past the ${this.channelCount}-channel frame this link carries`,
      }
    }
    const value = clampPwm(pwm)
    if (this.cut && this.activatesMode(auxIndex, value)) {
      return { ok: false, reason: 'motor cut is latched' }
    }
    this.values[channel] = value
    return { ok: true }
  }

  /**
   * The value this AUX channel rests at: the lowest PWM that activates no
   * configured mode. Null when no such value exists, undefined past the frame
   * width.
   */
  idleValueFor(auxIndex: number): number | null | undefined {
    if (auxIndex < 0 || auxIndex >= this.auxIdle.length) return undefined
    return this.auxIdle[auxIndex]
  }

  /** True when `pwm` on this AUX channel turns some configured mode on. */
  activatesMode(auxIndex: number, pwm: number): boolean {
    return boxesAt(this.ranges, auxIndex, pwm).size > 0
  }

  /** True while some channel holds this mode box on. */
  holdsBox(boxId: number): boolean {
    return this.ranges.some((r) => {
      const value = this.values[FIRST_AUX_CHANNEL + r.auxChannel]
      return r.boxId === boxId && value !== undefined && value >= r.rangeStart && value < r.rangeEnd
    })
  }

  /** The AUX writes that satisfy a mode request from the present picture. */
  planSwitches(request: SwitchRequest): SwitchPlan {
    return planSwitches(this.ranges, (aux) => this.values[FIRST_AUX_CHANNEL + aux], request)
  }

  /** The AUX values as they stand, in channel order. */
  switches(): number[] {
    return this.values.slice(FIRST_AUX_CHANNEL)
  }

  /** Put the throttle at a raw PWM. Refused while the cut is latched. */
  setThrottle(pwm: number): RcWriteResult {
    if (this.cut) return { ok: false, reason: 'motor cut is latched' }
    this.values[CH_THROTTLE] = clampPwm(pwm)
    return { ok: true }
  }

  /**
   * Latch a motor cut. Until it is released every emitted frame carries the
   * cut throttle, centered sticks, and every AUX at its idle value, so the
   * arm switch goes low with it.
   */
  engageCut(): void {
    this.cut = true
    this.reset()
    this.values[CH_THROTTLE] = RC_THROTTLE_CUT
  }

  /** Release the latch and return the frame to its rest position. */
  releaseCut(): void {
    this.cut = false
    this.reset()
  }

  /** Serialize the current picture as an `MSP_SET_RAW_RC` payload. */
  toPayload(): Uint8Array {
    const payload = new Uint8Array(this.channelCount * 2)
    for (let i = 0; i < this.channelCount; i++) {
      const v = this.values[i]
      payload[i * 2] = v & 0xff
      payload[i * 2 + 1] = (v >> 8) & 0xff
    }
    return payload
  }

  /**
   * Lowest PWM on this AUX channel that activates no configured mode, or null
   * when the ranges leave no such value.
   */
  private computeAuxIdle(auxIndex: number): number | null {
    const ends = this.ranges.filter((r) => r.auxChannel === auxIndex).map((r) => r.rangeEnd)
    const candidates = [RC_MIN, RC_FLOOR, RC_CEIL, RC_MAX, ...ends]
    return candidates.find((pwm) => pwm >= RC_FLOOR && pwm <= RC_CEIL && !this.activatesMode(auxIndex, pwm)) ?? null
  }
}
