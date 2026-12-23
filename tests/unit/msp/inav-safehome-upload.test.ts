/**
 * iNav clears a slot's landing approach whenever its safehome is written, so an
 * upload reads the approach first and puts it back. An approach that could not
 * be read must stop the upload: written as "there is none", it would be erased.
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from 'vitest'
import { inavUploadSafehomes } from '@/lib/protocol/msp-adapter/inav/mission'
import { INAV_MSP } from '@/lib/protocol/msp/msp-decoders-inav'
import { MspErrorReply, type MspSerialQueue } from '@/lib/protocol/msp/msp-serial-queue'

const home = (index: number) => ({ index, enabled: true, lat: 12.97, lon: 77.59 })

/** A board that fails `cmd` for `slot` with `failure`. */
function fc(fail?: { cmd: number; slot?: number; failure: Error }) {
  const writes: [cmd: number, slot: number][] = []
  const queue = {
    send: async (cmd: number, payload = new Uint8Array(0)) => {
      const slot = payload[0]
      if (fail && cmd === fail.cmd && (fail.slot === undefined || slot === fail.slot)) throw fail.failure
      if (cmd !== INAV_MSP.MSP2_INAV_FW_APPROACH) writes.push([cmd, slot])
      const reply = new Uint8Array(15)
      reply[0] = slot
      return { command: cmd, payload: reply }
    },
  }
  return { queue: queue as unknown as MspSerialQueue, writes }
}

const { MSP2_INAV_SET_SAFEHOME: SET_HOME, MSP2_INAV_SET_FW_APPROACH: SET_APPROACH, MSP2_INAV_FW_APPROACH: GET_APPROACH } = INAV_MSP

describe('iNav safehome upload', () => {
  it('writes the given slots only, each followed by its landing approach', async () => {
    const { queue, writes } = fc()
    expect((await inavUploadSafehomes(queue, [home(2), home(5)])).success).toBe(true)
    expect(writes).toEqual([[SET_HOME, 2], [SET_APPROACH, 2], [SET_HOME, 5], [SET_APPROACH, 5]])
  })

  it('writes nothing when a landing approach does not answer', async () => {
    const { queue, writes } = fc({ cmd: GET_APPROACH, slot: 5, failure: new Error('MSP timeout') })
    const result = await inavUploadSafehomes(queue, [home(2), home(5)])
    expect(result.success).toBe(false)
    expect(result.message).toMatch(/slot 5 failed .*timeout.*no slots were written/)
    expect(writes).toEqual([])
  })

  it('writes the safehome alone on a build that has no landing approaches', async () => {
    const { queue, writes } = fc({ cmd: GET_APPROACH, failure: new MspErrorReply(GET_APPROACH) })
    expect((await inavUploadSafehomes(queue, [home(3)])).success).toBe(true)
    expect(writes).toEqual([[SET_HOME, 3]])
  })

  it('says which slots were written when one is refused', async () => {
    const { queue } = fc({ cmd: SET_HOME, slot: 3, failure: new MspErrorReply(SET_HOME) })
    const result = await inavUploadSafehomes(queue, [home(0), home(2), home(3)])
    expect(result.success).toBe(false)
    expect(result.message).toMatch(/slot 3 failed .*slots 0, 2 were written/)
  })

  it('refuses a slot the board does not have', async () => {
    const { queue, writes } = fc()
    expect((await inavUploadSafehomes(queue, [home(8)])).success).toBe(false)
    expect(writes).toEqual([])
  })
})
