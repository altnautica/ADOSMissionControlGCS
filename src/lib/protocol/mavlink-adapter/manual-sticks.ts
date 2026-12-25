/**
 * MAVLink adapter: the operator's sticks as MANUAL_CONTROL frames.
 * @module protocol/mavlink-adapter/manual-sticks
 */

import { encodeManualControl, MANUAL_AXIS_NOT_PROVIDED } from '../encoders'
import type { CommandContext } from './commands'

/**
 * How long a rover holds centred sticks before its override is cleared. It
 * samples its RC input at 50 Hz, so a clear that arrives with the centred
 * frame would replace it before it was ever read.
 */
const CENTRE_HOLD_MS = 100

type StickContext = Pick<CommandContext, 'transport' | 'firmwareHandler' | 'targetSysId' | 'sysId' | 'compId'>

const unit = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0))

export class ManualSticks {
  private clearTimer: ReturnType<typeof setTimeout> | null = null
  private clearsOwed = 0

  /** @param context The adapter's live link and identity. */
  constructor(private readonly context: () => StickContext) {}

  /**
   * One normalized stick frame. Roll, pitch and yaw are -1..1 and fill the
   * -1000..1000 axis range; throttle is 0..1 with 0 as the stick fully down.
   */
  send(roll: number, pitch: number, throttle: number, yaw: number, buttons: number): void {
    // Sticks in use again: a clear still owed would drop them.
    this.cancelClear()
    this.write(
      Math.round(unit(pitch) * 1000),
      Math.round(unit(roll) * 1000),
      this.throttleAxis(Math.max(0, unit(throttle))),
      Math.round(unit(yaw) * 1000),
      buttons,
    )
  }

  /**
   * Take the sticks off the vehicle.
   *
   * ArduPilot clears a channel's override for an axis that is not provided, so
   * the RC receiver has the channel again. With no receiver the channel keeps
   * the last value it read, so a rover, whose centred throttle is a stop, is
   * centred first. ArduSub and PX4 before 1.16 scale that value as a
   * deflection far past full stick, so everything else gets centred sticks,
   * which it holds until its own stick timeout.
   */
  release(): void {
    switch (this.context().firmwareHandler?.firmwareType) {
      case 'ardupilot-copter':
      case 'ardupilot-plane':
        this.clear()
        return
      case 'ardupilot-rover':
        this.clearsOwed += 1
        if (this.clearTimer !== null) return
        this.centre()
        this.clearTimer = setTimeout(() => {
          const owed = this.clearsOwed
          this.cancelClear()
          for (let i = 0; i < owed; i++) this.clear()
        }, CENTRE_HOLD_MS)
        return
      default:
        this.centre()
    }
  }

  private cancelClear(): void {
    clearTimeout(this.clearTimer ?? undefined)
    this.clearTimer = null
    this.clearsOwed = 0
  }

  private clear(): void {
    const none = MANUAL_AXIS_NOT_PROVIDED
    this.write(none, none, none, none, 0)
  }

  private centre(): void {
    this.write(0, 0, this.throttleAxis(0.5), 0, 0)
  }

  /**
   * MANUAL_CONTROL z for a 0..1 throttle. ArduPilot's rovers and boats take
   * -1000..1000 with 0 as stopped; every other vehicle takes 0..1000, and
   * where the thrust is reversible (ArduSub, a PX4 rover) reads 500 as none.
   */
  private throttleAxis(throttle: number): number {
    const rover = this.context().firmwareHandler?.firmwareType === 'ardupilot-rover'
    return Math.round(rover ? throttle * 2000 - 1000 : throttle * 1000)
  }

  private write(x: number, y: number, z: number, r: number, buttons: number): void {
    const { transport, targetSysId, sysId, compId } = this.context()
    if (!transport?.isConnected) return
    transport.send(encodeManualControl(targetSysId, x, y, z, r, buttons, sysId, compId))
  }
}
