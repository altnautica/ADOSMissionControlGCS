/**
 * iNav answers its logic conditions one slot at a time and refuses the first
 * slot past its table. A reply that never comes is something else: a table cut
 * short there would be saved back with its later conditions gone.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from 'vitest'
import { changedSlots } from '@/components/fc/msp/changed-slots'
import { MSPAdapter } from '@/lib/protocol/msp-adapter'
import { inavDownloadLogicConditions } from '@/lib/protocol/msp-adapter/inav/programming'
import { INAV_MSP } from '@/lib/protocol/msp/msp-decoders-inav'
import { MspErrorReply, isMspRefusal, type MspSerialQueue } from '@/lib/protocol/msp/msp-serial-queue'
import { SettingsError } from '@/lib/protocol/msp/settings'

/** A board whose slot `failAt` answers with `failure`; every other slot holds its own number as operand A. */
function board(failAt: number, failure: Error) {
  const sent: { cmd: number; payload: number[] }[] = []
  const queue = {
    send: async (cmd: number, payload = new Uint8Array(0)) => {
      sent.push({ cmd, payload: Array.from(payload) })
      if (cmd !== INAV_MSP.MSP2_INAV_LOGIC_CONDITIONS_SINGLE) return { command: cmd, payload: new Uint8Array(0) }
      if (payload[0] === failAt) throw failure
      return { command: cmd, payload: new Uint8Array([1, 0xff, 2, 0, payload[0], 0, 0, 0, 0, 0, 0, 0, 0, 0]) }
    },
  }
  return { queue: queue as unknown as MspSerialQueue, sent }
}

describe('iNav logic conditions', () => {
  it('fail to read when one slot does not answer', async () => {
    const { queue } = board(20, new Error('MSP timeout: command 8251 after 3 attempts'))
    await expect(inavDownloadLogicConditions(queue)).rejects.toThrow(/timeout/)
  })

  it('end where the board refuses a slot', async () => {
    const { queue } = board(32, new MspErrorReply(INAV_MSP.MSP2_INAV_LOGIC_CONDITIONS_SINGLE))
    const table = await inavDownloadLogicConditions(queue)
    expect(table).toHaveLength(32)
    expect(table[31].operandAValue).toBe(31)
  })

  it('write only the slot that changed, under its own number', async () => {
    const { queue, sent } = board(64, new Error('never asked'))
    const saved = await inavDownloadLogicConditions(queue)
    const draft = saved.with(40, { ...saved[40], operandAValue: 7 })
    const adapter = new MSPAdapter()
    ;(adapter as unknown as { queue: unknown }).queue = queue
    sent.length = 0
    expect((await adapter.uploadLogicConditions(changedSlots(draft, saved))).success).toBe(true)
    expect(sent.map((s) => [s.cmd, s.payload[0], s.payload[5]])).toEqual([[INAV_MSP.MSP2_INAV_SET_LOGIC_CONDITIONS, 40, 7]])
  })
})

describe('what counts as a refusal', () => {
  it('is an error reply, also inside the error a client wraps it in', () => {
    const reply = new MspErrorReply(1)
    expect(isMspRefusal(reply)).toBe(true)
    expect(isMspRefusal(new SettingsError('Failed to read', 'x', reply))).toBe(true)
  })

  it('is not a timeout, wrapped or not', () => {
    const timeout = new Error('MSP timeout')
    expect(isMspRefusal(timeout)).toBe(false)
    expect(isMspRefusal(new SettingsError('Failed to read', 'x', timeout))).toBe(false)
  })
})
