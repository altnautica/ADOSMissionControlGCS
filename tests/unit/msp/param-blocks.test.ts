/**
 * @license GPL-3.0-only
 *
 * One Betaflight message holds many parameters. A page asks for it once and a
 * save writes it once, but a copy kept any longer would show, and write back,
 * what the board no longer holds.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MSP } from '@/lib/protocol/msp/msp-constants'
import type { MspSerialQueue } from '@/lib/protocol/msp/msp-serial-queue'
import { MspBlocks } from '@/lib/protocol/msp-adapter/blocks'
import { connectBoard, statusEx } from '../../helpers/fake-msp-board'

describe('configuration messages', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const open = () => {
    const send = vi.fn(async (_cmd: number) => ({ payload: new Uint8Array(30) }))
    return { send, blocks: new MspBlocks({ send } as unknown as MspSerialQueue) }
  }

  it('are asked for once while a page opens, and again later', async () => {
    const { send, blocks } = open()
    await Promise.all([blocks.read(MSP.MSP_BATTERY_CONFIG), blocks.read(MSP.MSP_BATTERY_CONFIG)])
    await blocks.read(MSP.MSP_BATTERY_CONFIG)
    expect(send).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(3000)
    await blocks.read(MSP.MSP_BATTERY_CONFIG)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('are asked for again once something else may have changed them', async () => {
    const { send, blocks } = open()
    await blocks.read(MSP.MSP_BATTERY_CONFIG)
    blocks.clear()
    await blocks.read(MSP.MSP_BATTERY_CONFIG)
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('a save of several gains', () => {
  /** A board that stores its gains, holds D at 90 at most, and can change profile. */
  const connect = async () => {
    const pid = new Array(30).fill(40)
    let profile = 0
    const link = await connectBoard('BTFL', {
      replies: [
        [MSP.MSP_PID, () => pid],
        [MSP.MSP_SET_PID, (p) => { p.forEach((v, i) => { pid[i] = i === 2 ? Math.min(v, 90) : v }); return [] }],
        [MSP.MSP_STATUS_EX, () => statusEx(profile)],
      ],
    })
    return { ...link, pid, moveTo: (n: number) => { profile = n } }
  }

  it('is one write, and answers with what the board kept', async () => {
    const { adapter, board } = await connect()
    const results = await adapter.setParameters(new Map([['BF_PID_ROLL_P', 50], ['BF_PID_ROLL_I', 60], ['BF_PID_ROLL_D', 200], ['NO_SUCH', 1]]))
    expect(board.payloads(MSP.MSP_SET_PID)).toHaveLength(1)
    expect(results.get('BF_PID_ROLL_P')).toMatchObject({ success: true, value: 50 })
    expect(results.get('BF_PID_ROLL_D')).toMatchObject({ success: false, value: 90, message: 'The flight controller kept BF_PID_ROLL_D at 90' })
    expect(results.get('NO_SUCH')).toMatchObject({ success: false })
    await adapter.disconnect()
  })

  it('is refused once the vehicle is on another profile, until the gains are read again', async () => {
    const { adapter, board, moveTo } = await connect()
    await adapter.getParameter('BF_PID_ROLL_P')
    moveTo(1)
    expect(await adapter.setParameter('BF_PID_ROLL_P', 50)).toMatchObject({ success: false, message: 'The vehicle is now on profile 2. Refresh to edit it.' })
    expect(board.payloads(MSP.MSP_SET_PID)).toEqual([])
    await adapter.getParameter('BF_PID_ROLL_P', { fresh: true })
    expect((await adapter.setParameter('BF_PID_ROLL_P', 50)).success).toBe(true)
    await adapter.disconnect()
  })
})
