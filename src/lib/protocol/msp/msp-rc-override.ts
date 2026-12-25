/**
 * The single owner of RC-override traffic on an MSP link.
 *
 * Wraps {@link MspRcChannels} with what a channel picture cannot do by itself:
 * decide whether the frame is worth putting on the wire at all, and keep it
 * there for as long as it is meant to count.
 *
 * Whether the frame is worth sending is not a detail. `MSP_SET_RAW_RC` only
 * reaches `rcData[]` when the flight controller's receiver provider is MSP;
 * with any other receiver the flight controller parses the frame and throws it
 * away. A sender that reports success in that case is describing something
 * that did not happen, and arming through it fails silently. A picture built
 * without knowing the mode ranges is worse: any resting value may be the arm
 * switch, so nothing is sent until the ranges have been read.
 *
 * Keeping it there is the other half. On this link the frames are the
 * receiver: a few hundred milliseconds without one is a lost radio link, and
 * the flight controller goes into failsafe. A switch set once would last one
 * frame, so the picture repeats at 25 Hz until the sticks are released. Stick
 * positions are never repeated past the source that sent them: when it stops,
 * the repeat stops with it and the flight controller's own failsafe takes the
 * aircraft, unless a navigation switch raised from here is flying it.
 *
 * @module protocol/msp/msp-rc-override
 */

import type { ModeRange } from './msp-mode-map'
import { CH_THROTTLE, MspRcChannels, RC_MID, RC_MIN, type RcWriteResult } from './msp-rc-channels'
import type { SwitchRequest } from './msp-switch-plan'
import { startHeartbeatTimer } from '../mavlink-adapter/heartbeat-timer'

/** Cadence of the repeated picture: 25 Hz. */
export const RC_REPEAT_MS = 40
/** A frame newer than this stands in for a repeat; under the cadence, so a timer that fires early skips none. */
const RESEND_AFTER_MS = 30
/** Age at which the last stick frame no longer describes a live stick. */
const STICKS_STALE_MS = 500
/** Below this the flight controller reads the throttle as low (`min_check`). */
const THROTTLE_LOW_MAX = 1100

/**
 * What a raised navigation mode needs of the sticks. `altitude` holds the
 * height at the throttle position it was engaged with and climbs or sinks on
 * any other, so an idle throttle would descend; `automatic` ignores it.
 */
export type NavigationHold = 'automatic' | 'altitude'

export interface MspRcOverrideOptions {
  /** Fire-and-forget transmit of one `MSP_SET_RAW_RC` payload. */
  send: (payload: Uint8Array) => void
  /** Null when the flight controller's mode ranges could not be read. */
  modeRanges: readonly ModeRange[] | null
  /**
   * True only when the flight controller's receiver provider is MSP. Read from
   * the feature bitmask at connect; false when it could not be read, because
   * an unread feature word is not evidence that the override works.
   */
  rxMspEnabled: boolean
}

/** The switches as they stood before a command, to put them back. */
export interface SavedSwitches {
  readonly switches: readonly number[]
  readonly navigation: NavigationHold | null
  readonly throttle: number
}

export class MspRcOverride {
  private readonly channels: MspRcChannels
  private readonly send: (payload: Uint8Array) => void
  private readonly rxMspEnabled: boolean
  private rangesKnown: boolean
  /** Set while the port carries something other than MSP. */
  private suspended = false
  private destroyed = false

  private stopTimer: (() => void) | null = null
  /** When the picture went on the wire to stay; null while it is not repeated. */
  private repeatingSince: number | null = null
  private lastSentAt = 0
  /** When the sticks were last written by a live source; null when none has them. */
  private sticksAt: number | null = null
  /** The navigation mode raised from here, if any. */
  private navigation: NavigationHold | null = null
  /** The throttle at which an `altitude` hold keeps its height. */
  private holdThrottle = RC_MID
  private commands = 0

  constructor(opts: MspRcOverrideOptions) {
    this.channels = new MspRcChannels(opts.modeRanges ?? [])
    this.rangesKnown = opts.modeRanges !== null
    this.rxMspEnabled = opts.rxMspEnabled
    this.send = opts.send
  }

  /** Why this link cannot carry an RC override, or null when it can. */
  get blockedReason(): string | null {
    if (!this.rxMspEnabled) {
      return 'the flight controller is not configured for an MSP receiver, so it discards RC override frames'
    }
    if (!this.rangesKnown) {
      return 'the mode ranges could not be read, so no AUX value is known to be safe'
    }
    const unsafe = this.channels.unsafeAux()
    return unsafe.length > 0 ? unsafe.map((u) => u.reason).join('; ') : null
  }

  get isCut(): boolean { return this.channels.isCut }
  get channelCount(): number { return this.channels.channelCount }
  /** False after a failed read of the mode ranges. */
  get hasModeRanges(): boolean { return this.rangesKnown }
  /** True while the picture is being repeated. */
  get isHolding(): boolean { return this.repeatingSince !== null }
  /** How long the picture has been on the wire without a break. */
  get steadyMs(): number { return this.repeatingSince === null ? 0 : Date.now() - this.repeatingSince }
  /** Counts switch commands, so a caller that waits can tell a newer one took over. */
  get commandCount(): number { return this.commands }

  /** The current PWM on an RC channel index, or undefined past the frame width. */
  channelValue(channel: number): number | undefined {
    return this.channels.channelValue(channel)
  }

  /**
   * The value an AUX channel rests at with every mode on it off. Null when the
   * configured ranges leave no such value, undefined past the frame width.
   */
  idleValueFor(auxIndex: number): number | null | undefined {
    return this.channels.idleValueFor(auxIndex)
  }

  /** True while the picture holds this mode box on. */
  holdsBox(boxId: number): boolean {
    return this.channels.holdsBox(boxId)
  }

  /**
   * Take the mode ranges the flight controller now holds, or null when they
   * are not known. Without them the override sends nothing and forgets its
   * switches: a value that rested outside every range may now be the arm
   * switch.
   */
  setModeRanges(ranges: readonly ModeRange[] | null): void {
    this.rangesKnown = ranges !== null
    if (ranges) {
      this.channels.setRanges(ranges)
      return
    }
    this.commands++
    this.goSilent()
    if (!this.channels.isCut) this.channels.reset()
  }

  /** Stop and resume traffic around a session that owns the port, such as the command line. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended
    if (this.repeatingSince !== null) this.repeatingSince = Date.now()
  }

  /**
   * Emit a live stick frame. Roll, pitch, and yaw are -1..1; throttle is 0..1
   * with 0 as idle. Nothing is transmitted when the write is refused.
   */
  sendSticks(roll: number, pitch: number, throttle: number, yaw: number): RcWriteResult {
    return this.write(() => {
      const write = this.channels.setSticks(roll, pitch, throttle, yaw)
      if (write.ok) this.sticksAt = Date.now()
      return write
    })
  }

  /**
   * The stick source let go: centre roll, pitch and yaw and emit the frame.
   * The throttle keeps its last value, because idling it would drop an
   * aircraft that is flying. The repeat ends here, so the flight controller
   * sees its receiver go quiet, unless a navigation mode raised from here
   * still flies the aircraft.
   */
  releaseSticks(): RcWriteResult {
    const gate = this.gate()
    if (!gate.ok) return gate
    const write = this.channels.centreSticks()
    if (!write.ok) return write
    this.sticksAt = null
    if (this.navigation === 'altitude') this.channels.setThrottle(this.holdThrottle)
    this.transmit()
    if (this.navigation === null) this.goSilent()
    return { ok: true }
  }

  /**
   * Drive one AUX channel to a PWM value and hold it. `auxIndex` is 0-based,
   * matching the `auxChannel` field of a mode range.
   */
  setAux(auxIndex: number, pwm: number): RcWriteResult {
    return this.write(() => {
      const write = this.channels.setAux(auxIndex, pwm)
      if (write.ok) this.commands++
      return write
    })
  }

  /** Whether {@link setSwitches} would accept this request now. */
  checkSwitches(request: SwitchRequest): RcWriteResult {
    const gate = this.gate()
    if (!gate.ok) return gate
    const plan = this.channels.planSwitches(request)
    return plan.ok ? { ok: true } : plan
  }

  /**
   * Raise and lower mode switches in one frame and hold them. `navigation`
   * names what the raised mode needs of the sticks when no live source has
   * them.
   */
  setSwitches(request: SwitchRequest, navigation?: NavigationHold): RcWriteResult {
    return this.write(() => {
      if (this.channels.isCut) return { ok: false, reason: 'motor cut is latched' }
      const plan = this.channels.planSwitches(request)
      if (!plan.ok) return plan
      for (const [aux, pwm] of plan.writes) this.channels.setAux(aux, pwm)
      this.commands++
      if (navigation) {
        this.navigation = navigation
        if (navigation === 'altitude') this.engageAltitudeHold()
      }
      return { ok: true }
    })
  }

  /**
   * Hold the picture arming starts from: the given switches off, no navigation
   * mode raised, and idle throttle unless a live source has the sticks.
   */
  restForArming(off: readonly number[]): RcWriteResult {
    this.releaseCut()
    return this.write(() => {
      const plan = this.channels.planSwitches({ off })
      if (!plan.ok) return plan
      for (const [aux, pwm] of plan.writes) this.channels.setAux(aux, pwm)
      this.commands++
      this.navigation = null
      if (this.sticksAt === null) this.channels.restSticks()
      return { ok: true }
    })
  }

  saveSwitches(): SavedSwitches {
    return {
      switches: this.channels.switches(),
      navigation: this.navigation,
      throttle: this.channels.channelValue(CH_THROTTLE) ?? RC_MIN,
    }
  }

  /** Put the switches back as they were; a live stick keeps its throttle. */
  restoreSwitches(saved: SavedSwitches): RcWriteResult {
    return this.write(() => {
      if (this.channels.isCut) return { ok: false, reason: 'motor cut is latched' }
      saved.switches.forEach((pwm, aux) => this.channels.setAux(aux, pwm))
      this.navigation = saved.navigation
      if (this.sticksAt === null) this.channels.setThrottle(saved.throttle)
      return { ok: true }
    })
  }

  /** Latch a motor cut and hold it on the wire. Idempotent. */
  engageCut(): RcWriteResult {
    return this.write(() => {
      this.commands++
      this.navigation = null
      this.sticksAt = null
      this.channels.engageCut()
      return { ok: true }
    })
  }

  /** Release the latch. The frame returns to idle throttle and every mode off. */
  releaseCut(): void {
    if (!this.channels.isCut) return
    this.channels.releaseCut()
    if (this.gate().ok) this.transmit()
  }

  /** Stop for good. Called when the link goes away. */
  destroy(): void {
    this.destroyed = true
    this.goSilent()
    this.stopTimer?.()
    this.stopTimer = null
  }

  /**
   * The flight controller takes the throttle at engagement as the height-hold
   * neutral, or mid stick when that throttle is low.
   */
  private engageAltitudeHold(): void {
    const throttle = this.channels.channelValue(CH_THROTTLE) ?? RC_MIN
    this.holdThrottle = this.sticksAt !== null && throttle > THROTTLE_LOW_MAX ? throttle : RC_MID
    if (this.sticksAt === null) this.channels.setThrottle(this.holdThrottle)
  }

  private gate(): RcWriteResult {
    if (this.destroyed) return { ok: false, reason: 'link closed' }
    if (this.suspended) return { ok: false, reason: 'the command line has the port' }
    const reason = this.blockedReason
    return reason === null ? { ok: true } : { ok: false, reason }
  }

  /** Change the picture, send it, and keep it on the wire. */
  private write(change: () => RcWriteResult): RcWriteResult {
    const gate = this.gate()
    if (!gate.ok) return gate
    const changed = change()
    if (!changed.ok) return changed
    this.repeatingSince ??= Date.now()
    this.stopTimer ??= startHeartbeatTimer(() => this.repeat(), RC_REPEAT_MS)
    this.transmit()
    return { ok: true }
  }

  private transmit(): void {
    this.lastSentAt = Date.now()
    this.send(this.channels.toPayload())
  }

  private repeat(): void {
    if (this.repeatingSince === null || !this.gate().ok) return
    try {
      if (this.sticksAt !== null && Date.now() - this.sticksAt > STICKS_STALE_MS) {
        this.releaseSticks()
        return
      }
      // A live stick stream is already carrying the picture.
      if (Date.now() - this.lastSentAt >= RESEND_AFTER_MS) this.transmit()
    } catch {
      // The transport is closing; its close event ends this override.
    }
  }

  private goSilent(): void {
    this.repeatingSince = null
    this.sticksAt = null
    this.navigation = null
  }
}
