/**
 * @license GPL-3.0-only
 *
 * An MSP config write only changes the flight controller's RAM, and the save
 * that made it ends with one MSP_EEPROM_WRITE. A table writer that added its
 * own would wear the flash once per table, and on a page with several tables
 * would store a half-written configuration.
 */

import { describe, it, expect } from 'vitest'

import { MSPAdapter } from '../msp-adapter'
import { MSP } from '../msp/msp-constants'
import { INAV_MSP } from '../msp/msp-decoders-inav'
import type { MspModeRange } from '../types'

const servo = { min: 1000, max: 2000, middle: 1500, rate: 100 }
const approach = { number: 2, approachAlt: 0, landAlt: 0, approachDirection: 0, landHeading1: 0, landHeading2: 0, isSeaLevelRef: false }
const range: MspModeRange = { boxId: 1, auxChannel: 0, rangeStart: 1700, rangeEnd: 2100 }

/** The adapter over a queue that records what it is sent; the board has 2 mode-range slots, 2 motors and 1 servo. */
function connected() {
  const adapter = new MSPAdapter()
  const sent: number[] = []
  const replies: Record<number, Uint8Array> = {
    [MSP.MSP_MODE_RANGES]: new Uint8Array(8),
    [INAV_MSP.MSP2_INAV_MIXER]: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 2, 1]),
    [INAV_MSP.MSP2_INAV_CUSTOM_OSD_ELEMENTS]: new Uint8Array([8, 16, 3]),
  }
  const queue = {
    send: async (cmd: number) => {
      sent.push(cmd)
      return { command: cmd, payload: replies[cmd] ?? new Uint8Array(15) }
    },
  }
  ;(adapter as unknown as { queue: unknown }).queue = queue
  return { adapter, sent }
}

describe('MSP table writers', () => {
  it.each<[string, number, (a: MSPAdapter) => Promise<unknown>]>([
    ['LED palette', MSP.MSP_SET_LED_COLORS, (a) => a.setLedColors([{ h: 120, s: 255, v: 255 }])],
    ['mode ranges', MSP.MSP_SET_MODE_RANGE, (a) => a.setModeRanges([{ index: 0, rule: range }])],
    ['servos', INAV_MSP.MSP2_INAV_SET_SERVO_CONFIG, (a) => a.setServoConfigs([{ index: 3, rule: servo }])],
    ['timer modes', INAV_MSP.MSP2_INAV_SET_TIMER_OUTPUT_MODE, (a) => a.setTimerOutputMode([{ timerId: 1, mode: 2 }])],
    ['landing approach', INAV_MSP.MSP2_INAV_SET_FW_APPROACH, (a) => a.setFwApproach(approach)],
    ['safehomes', INAV_MSP.MSP2_INAV_SET_SAFEHOME, (a) => a.uploadSafehomes([{ index: 1, enabled: true, lat: 1, lon: 1 }])],
    ['motor mixer', INAV_MSP.MSP2_COMMON_SET_MOTOR_MIXER, (a) => a.uploadMotorMixer([{ throttle: 1, roll: 0, pitch: 0, yaw: 0 }])],
  ])('write the %s and leave the flash to the save', async (_name, write, run) => {
    const { adapter, sent } = connected()
    await run(adapter)
    expect(sent).toContain(write)
    expect(sent).not.toContain(MSP.MSP_EEPROM_WRITE)
  })
})
