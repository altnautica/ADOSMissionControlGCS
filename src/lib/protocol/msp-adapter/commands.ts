/**
 * MSP adapter — sticks, motor test, reboot, calibration and storage commands,
 * and the refusals for what MSP firmware has no command for. Arming lives in
 * `arming`, the iNav navigation modes in `nav-modes`.
 *
 * @module protocol/msp-adapter-commands
 */

import type { CommandResult, UnifiedFlightMode, MissionItem, LogEntry, LogDownloadProgressCallback } from '../types'
import { formatErrorMessage } from '@/lib/utils'
import type { MspSerialQueue } from '../msp/msp-serial-queue'
import { MSP } from '../msp/msp-constants'
import { NOT_CONNECTED, NOT_SUPPORTED, type MspCommandContext } from './command-context'

function writeU16(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff
  buf[offset + 1] = (value >> 8) & 0xff
}

export async function mspSetFlightMode(_ctx: MspCommandContext, _mode: UnifiedFlightMode): Promise<CommandResult> {
  return {
    success: false, resultCode: -1,
    message: 'Use AUX mode ranges to activate modes. Direct mode switching is not supported in MSP.',
  }
}

/**
 * Emit one live stick frame. Roll, pitch, and yaw are -1..1; throttle is 0..1
 * with 0 as idle, matching what the MAVLink adapter scales. The channel model
 * decides whether the frame reaches the wire; a refused frame is not sent.
 */
export function mspSendManualControl(ctx: MspCommandContext, roll: number, pitch: number, throttle: number, yaw: number): void {
  ctx.rc?.sendSticks(roll, pitch, throttle, yaw)
}

/**
 * Per-link motor-test stop timers.
 *
 * MSP has no server-side motor-test timeout: `MSP_SET_MOTOR` is a level, not
 * a pulse. Betaflight and iNav copy it into `motor_disarmed[]`, which the
 * mixer outputs whenever the craft is disarmed and which only a mixer re-init
 * (reboot) resets; neither link loss nor RC failsafe clears it. Every
 * non-idle frame therefore carries a duration, and the idle frame is
 * scheduled here, keyed by the link's own queue so two adapters cannot cancel
 * each other's test. A caller that wants a longer test re-sends its frame
 * before the duration runs out. If the link drops mid-test the stop cannot be
 * sent, so the output persists until {@link mspIdleMotorOutputs} runs on the
 * next connect or the FC reboots: keep holds short.
 */
const motorTestStops = new WeakMap<MspSerialQueue, ReturnType<typeof setTimeout>>()

/** Outputs carried by one MSP_SET_MOTOR frame. */
export const MSP_MOTOR_OUTPUTS = 8

function clearMotorTestStop(queue: MspSerialQueue): void {
  const timer = motorTestStops.get(queue)
  if (timer !== undefined) { clearTimeout(timer); motorTestStops.delete(queue) }
}

function motorFrame(throttlesPct: readonly number[]): Uint8Array {
  const payload = new Uint8Array(MSP_MOTOR_OUTPUTS * 2)
  for (let i = 0; i < MSP_MOTOR_OUTPUTS; i++) {
    const pct = Math.min(100, Math.max(0, throttlesPct[i] ?? 0))
    writeU16(payload, i * 2, Math.round(1000 + pct * 10))
  }
  return payload
}

/**
 * Drive every motor output in one MSP_SET_MOTOR frame, `throttlesPct[i]` in
 * percent for output i (missing entries idle), and idle them all once
 * `durationSeconds` elapses.
 *
 * An all-idle vector is the stop: it is always sent, armed or not, because
 * the FC keeps the last test value and would apply it again after the next
 * disarm. Any other vector is refused while armed, and refused without a
 * positive duration so the stop is always scheduled.
 */
export async function mspSetMotorOutputs(
  ctx: MspCommandContext,
  throttlesPct: readonly number[],
  durationSeconds: number,
): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (throttlesPct.length > MSP_MOTOR_OUTPUTS) {
    return { success: false, resultCode: -1, message: `Motor test covers at most ${MSP_MOTOR_OUTPUTS} outputs` }
  }
  const idle = throttlesPct.every((v) => v <= 0)
  if (!idle && ctx.isArmed?.()) {
    return { success: false, resultCode: -1, message: 'Motor test refused: vehicle is armed' }
  }
  if (!idle && !(durationSeconds > 0)) {
    return { success: false, resultCode: -1, message: 'Motor test refused: a test needs a duration so it stops on its own' }
  }
  const queue = ctx.queue
  try {
    clearMotorTestStop(queue)
    await queue.send(MSP.MSP_SET_MOTOR, motorFrame(throttlesPct))
    if (!idle) {
      motorTestStops.set(queue, setTimeout(() => {
        motorTestStops.delete(queue)
        void queue.send(MSP.MSP_SET_MOTOR, motorFrame([])).catch(() => {
          // The link went away; there is no channel left to send the stop on.
        })
      }, durationSeconds * 1000))
    }
    return {
      success: true, resultCode: 0,
      message: idle ? 'Motors idled' : `Motor outputs set for ${durationSeconds}s`,
    }
  } catch (err) {
    return { success: false, resultCode: -1, message: `Motor test failed: ${formatErrorMessage(err)}` }
  }
}

/** Spin one motor at `throttle` percent for `durationSeconds` with every other output idle. */
export async function mspMotorTest(
  ctx: MspCommandContext,
  motor: number,
  throttle: number,
  durationSeconds: number,
): Promise<CommandResult> {
  if (!Number.isInteger(motor) || motor < 0 || motor >= MSP_MOTOR_OUTPUTS) {
    return { success: false, resultCode: -1, message: `Motor ${motor} is not an MSP motor output` }
  }
  const throttles = Array.from({ length: MSP_MOTOR_OUTPUTS }, (_, i) => (i === motor ? throttle : 0))
  return mspSetMotorOutputs(ctx, throttles, durationSeconds)
}

/**
 * End a live motor test on disconnect. The FC would otherwise hold the test
 * value after the link closes, so the idle frame goes out fire-and-forget
 * before the queue is destroyed, and the pending stop timer is dropped.
 */
export function mspCancelMotorTest(queue: MspSerialQueue): void {
  if (!motorTestStops.has(queue)) return
  clearMotorTestStop(queue)
  mspIdleMotorOutputs(queue)
}

/**
 * Idle every motor output unconditionally. Sent on connect so a test value a
 * previous session left behind (its link dropped before the stop went out)
 * stops spinning the motor. Harmless when nothing was left: the idle value is
 * the firmware's own disarmed default.
 */
export function mspIdleMotorOutputs(queue: MspSerialQueue): void {
  queue.sendNoReply(MSP.MSP_SET_MOTOR, motorFrame([]))
}

/**
 * Refused while armed. Released Betaflight acts on MSP_SET_REBOOT in flight,
 * so a reboot sent to a flying quad stops the motors in the air; the GCS has
 * to be the one that says no.
 */
export async function mspReboot(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (ctx.isArmed?.()) {
    return { success: false, resultCode: -1, message: 'Reboot refused: vehicle is armed' }
  }
  try {
    const payload = new Uint8Array(1)
    payload[0] = 0
    await ctx.queue.send(MSP.MSP_SET_REBOOT, payload)
    return { success: true, resultCode: 0, message: 'Rebooting firmware' }
  } catch (err) {
    return { success: false, resultCode: -1, message: `Reboot failed: ${formatErrorMessage(err)}` }
  }
}

export async function mspRebootToBootloader(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  if (ctx.isArmed?.()) {
    return { success: false, resultCode: -1, message: 'Bootloader reboot refused: vehicle is armed' }
  }
  try {
    const payload = new Uint8Array(1)
    payload[0] = 1
    await ctx.queue.send(MSP.MSP_SET_REBOOT, payload)
    return { success: true, resultCode: 0, message: 'Rebooting to bootloader' }
  } catch (err) {
    return { success: false, resultCode: -1, message: `Bootloader reboot failed: ${formatErrorMessage(err)}` }
  }
}

export async function mspStartCalibration(
  ctx: MspCommandContext,
  type: 'accel' | 'gyro' | 'compass' | 'level' | 'airspeed' | 'baro' | 'rc' | 'esc' | 'compassmot',
): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  // iNav's MSP_ACC_CALIBRATION captures one of six accelerometer orientations;
  // it has no level-trim calibration (a tilted horizon is board alignment).
  if (type === 'level' && ctx.firmwareType === 'inav') {
    return { success: false, resultCode: -1, message: 'iNav has no level calibration; correct the horizon with board alignment' }
  }
  switch (type) {
    case 'accel':
    case 'level': {
      try {
        await ctx.queue.send(MSP.MSP_ACC_CALIBRATION)
        return { success: true, resultCode: 0, message: 'Accelerometer calibration started' }
      } catch (err) {
        return { success: false, resultCode: -1, message: `Accel cal failed: ${formatErrorMessage(err)}` }
      }
    }
    case 'compass': {
      try {
        await ctx.queue.send(MSP.MSP_MAG_CALIBRATION)
        return { success: true, resultCode: 0, message: 'Magnetometer calibration started' }
      } catch (err) {
        return { success: false, resultCode: -1, message: `Mag cal failed: ${formatErrorMessage(err)}` }
      }
    }
    default:
      return { success: false, resultCode: -1, message: `Calibration type '${type}' not supported by MSP` }
  }
}

export async function mspCommitParamsToFlash(ctx: MspCommandContext): Promise<CommandResult> {
  if (!ctx.queue) return NOT_CONNECTED
  try {
    await ctx.queue.send(MSP.MSP_EEPROM_WRITE)
    return { success: true, resultCode: 0, message: 'EEPROM saved' }
  } catch (err) {
    return { success: false, resultCode: -1, message: `EEPROM write failed: ${formatErrorMessage(err)}` }
  }
}

// Unsupported commands
export async function mspClearMission(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspSetHome(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspChangeSpeed(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspSetYaw(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspSetGeoFenceEnabled(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspSetServo(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspCameraTrigger(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspSetGimbalAngle(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspUploadMission(): Promise<CommandResult> { return NOT_SUPPORTED }
/** Rejects: a firmware without a mission store has nothing to read, and an empty
 *  list would replace the operator's plan as if the FC held no mission. */
export async function mspDownloadMission(): Promise<MissionItem[]> { throw new Error(NOT_SUPPORTED.message) }
export async function mspSetCurrentMissionItem(): Promise<CommandResult> { return NOT_SUPPORTED }
export async function mspResetParametersToDefault(): Promise<CommandResult> { return NOT_SUPPORTED }
/** Rejects: MSP has no onboard log list, and an empty list would claim the FC holds no logs. */
export async function mspGetLogList(): Promise<LogEntry[]> { throw new Error(NOT_SUPPORTED.message) }
export async function mspDownloadLog(_logId: number, _onProgress?: LogDownloadProgressCallback): Promise<Uint8Array> { throw new Error(NOT_SUPPORTED.message) }
export async function mspEraseAllLogs(): Promise<CommandResult> { return NOT_SUPPORTED }
