/**
 * Mode ranges carry Betaflight's permanent box ids (GPS RESCUE is 46, not its
 * position in a name list), so the modes a panel offers come from the FC's own
 * MSP_BOXNAMES + MSP_BOXIDS, and a save writes the slots it changes.
 */

import { describe, expect, it } from 'vitest'
import { mspGetModeBoxes, mspSetModeRanges } from '@/lib/protocol/msp-adapter/ranges'
import { MSP } from '@/lib/protocol/msp/msp-constants'
import type { MspSerialQueue } from '@/lib/protocol/msp/msp-serial-queue'

type Sent = { cmd: number; payload: number[] }

function fakeFc(replies: Record<number, Uint8Array>, failOn?: (s: Sent) => boolean) {
  const sent: Sent[] = []
  const queue = {
    send: async (cmd: number, payload?: Uint8Array) => {
      const s = { cmd, payload: Array.from(payload ?? []) }
      sent.push(s)
      if (failOn?.(s)) throw new Error('no ack')
      return { command: cmd, payload: replies[cmd] ?? new Uint8Array(0) }
    },
  } as unknown as MspSerialQueue
  return { queue, sent }
}

const ascii = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)))

describe('Betaflight mode boxes and ranges', () => {
  it('names each mode by its permanent id', async () => {
    const { queue } = fakeFc({
      [MSP.MSP_BOXNAMES]: ascii('ARM;ANGLE;GPS RESCUE;'),
      [MSP.MSP_BOXIDS]: new Uint8Array([0, 1, 46]),
    })
    expect(await mspGetModeBoxes(queue, true)).toEqual([
      { id: 0, name: 'ARM' },
      { id: 1, name: 'ANGLE' },
      { id: 46, name: 'GPS RESCUE' },
    ])
  })

  it('refuses a name list that does not line up with the id list', async () => {
    const { queue } = fakeFc({
      [MSP.MSP_BOXNAMES]: ascii('ARM;ANGLE;'),
      [MSP.MSP_BOXIDS]: new Uint8Array([0]),
    })
    await expect(mspGetModeBoxes(queue, true)).rejects.toThrow(/2 mode names but 1 mode ids/)
  })

  it('writes the given slots only, under their permanent id', async () => {
    const { queue, sent } = fakeFc({})
    const result = await mspSetModeRanges(queue, [
      { index: 0, rule: { boxId: 46, auxChannel: 2, rangeStart: 1700, rangeEnd: 2100, modeLogic: 1, linkedTo: 0 } },
      { index: 7, rule: { boxId: 0, auxChannel: 0, rangeStart: 900, rangeEnd: 900 } },
    ], true)
    expect(result.success).toBe(true)
    expect(sent.map((s) => s.payload)).toEqual([[0, 46, 2, 32, 48, 1, 0], [7, 0, 0, 0, 0, 0, 0]])
  })

  it('reports the slot a failed write stopped at', async () => {
    const rule = { boxId: 1, auxChannel: 0, rangeStart: 1700, rangeEnd: 2100 }
    const { queue } = fakeFc({}, (s) => s.payload[0] === 1)
    const result = await mspSetModeRanges(queue, [{ index: 0, rule }, { index: 1, rule }], false)
    expect(result.success).toBe(false)
    expect(result.message).toMatch(/slot 1 was not written/)
  })
})

describe('mode pages', () => {
  const box = (i: number) => ({ id: i + 1, name: `M${i}` })
  /** 40 modes, 32 to a page; `pages` false is a board that ignores the page number. */
  const board = (pages: boolean) => {
    const all = Array.from({ length: 40 }, (_, i) => box(i))
    const slice = (p?: Uint8Array) => all.slice(32 * (pages ? p?.[0] ?? 0 : 0), 32 * (pages ? p?.[0] ?? 0 : 0) + 32)
    return {
      send: async (cmd: number, p?: Uint8Array) => ({
        payload: cmd === MSP.MSP_BOXIDS ? Uint8Array.from(slice(p), (b) => b.id) : ascii(slice(p).map((b) => `${b.name};`).join('')),
      }),
    } as unknown as MspSerialQueue
  }

  it('are asked for until one is not full', async () => {
    const boxes = await mspGetModeBoxes(board(true), true)
    expect(boxes).toHaveLength(40)
    expect(boxes[39]).toEqual(box(39))
  })

  it('end with the first on firmware that has only one', async () => {
    expect(await mspGetModeBoxes(board(false), true)).toHaveLength(32)
  })
})
