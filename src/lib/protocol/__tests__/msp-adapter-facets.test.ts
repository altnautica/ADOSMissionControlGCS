/**
 * @license GPL-3.0-only
 *
 * The MSP adapter's facets follow the board it identified at connect: every
 * MSP link carries the MSP facet, and only an iNav flight controller carries
 * the iNav facet. A Betaflight board offering `facets.inav` would put iNav
 * panels (EZ Tune, geozones, safehomes) in front of a board that answers none
 * of their commands.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { MSPAdapter } from '../msp-adapter'
import { MSP } from '../msp/msp-constants'
import { INAV_MSP } from '../msp/msp-decoders-inav'
import { encodeResponseV1, encodeResponseV2 } from '../msp/msp-codec'
import { connectBoard } from '../../../../tests/helpers/fake-msp-board'
import type { Transport, TransportEventMap } from '../types'

const ascii = (s: string) => new TextEncoder().encode(s)
/** MSP2_INAV_MIXER: the platform type is the fourth byte. */
const mixerReply = (platformType: number) => new Uint8Array([0, 0, 0, platformType, 0, 0, 0, 12, 18])

/** The identity replies the connect handshake reads; anything else answers empty. */
function identityReplies(variant: 'INAV' | 'BTFL', platformType = 0): Map<number, Uint8Array> {
  return new Map([
    [MSP.MSP_API_VERSION, new Uint8Array([0, 2, 5])],
    [MSP.MSP_FC_VARIANT, ascii(variant)],
    [MSP.MSP_FC_VERSION, new Uint8Array([7, 1, 2])],
    // Board id, hardware revision (u16), board type.
    [MSP.MSP_BOARD_INFO, new Uint8Array([...ascii('MTKS'), 0, 0, 0])],
    [MSP.MSP_BOXNAMES, ascii('ARM;')],
    [MSP.MSP_BOXIDS, new Uint8Array([0])],
    [INAV_MSP.MSP2_INAV_MIXER, mixerReply(platformType)],
  ])
}

/** A flight controller on the other end of a byte transport, answering MSP v1 and v2 requests. */
class FakeMspBoard implements Transport {
  readonly type = 'webserial' as const
  readonly canCommand = true
  isConnected = true
  private handlers: { [K in keyof TransportEventMap]: Array<(data: TransportEventMap[K]) => void> } = {
    data: [], close: [], error: [],
  }

  constructor(private readonly replies: Map<number, Uint8Array>) {}

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> { this.isConnected = false }

  on<K extends keyof TransportEventMap>(event: K, handler: (data: TransportEventMap[K]) => void): void {
    this.handlers[event].push(handler)
  }

  off<K extends keyof TransportEventMap>(event: K, handler: (data: TransportEventMap[K]) => void): void {
    const list = this.handlers[event] as Array<(data: TransportEventMap[K]) => void>
    const i = list.indexOf(handler)
    if (i >= 0) list.splice(i, 1)
  }

  send(frame: Uint8Array): void {
    // `$M<` size cmd … (v1) or `$X<` flag cmdLo cmdHi … (v2).
    if (frame[0] !== 0x24 || frame[2] !== 0x3c) return
    const v2 = frame[1] === 0x58
    const command = v2 ? frame[4] | (frame[5] << 8) : frame[4]
    const payload = this.replies.get(command) ?? new Uint8Array()
    const reply = v2 ? encodeResponseV2(command, payload) : encodeResponseV1(command, payload)
    queueMicrotask(() => {
      for (const handler of this.handlers.data) handler(reply)
    })
  }
}

describe('MSP adapter facets', () => {
  let adapter: MSPAdapter | null = null

  afterEach(async () => {
    await adapter?.disconnect()
    adapter = null
  })

  it.each([
    ['multirotor', 0, 'copter', 0], ['airplane', 1, 'plane', 0], ['helicopter', 2, 'copter', 4],
    ['tricopter', 3, 'copter', 0], ['rover', 4, 'rover', 0], ['boat', 5, 'rover', 0],
  ])('takes the class of an iNav %s from its mixer', async (_name, platform, vehicleClass, vehicleType) => {
    adapter = new MSPAdapter()
    const info = await adapter.connect(new FakeMspBoard(identityReplies('INAV', platform)))
    expect(info).toMatchObject({ vehicleClass, vehicleType })
  })

  it('takes the class again when the mixer profile changes', async () => {
    adapter = new MSPAdapter()
    const replies = identityReplies('INAV', 0)
    await adapter.connect(new FakeMspBoard(replies))
    replies.set(INAV_MSP.MSP2_INAV_MIXER, mixerReply(1))
    expect((await adapter.selectMixerProfile(1)).success).toBe(true)
    expect(adapter.getVehicleInfo()?.vehicleClass).toBe('plane')
  })

  it.each([
    ['its bytes in memory order', [0x2c, 0, 0x41, 0, 0x0f, 0x51, 0x37, 0x30, 0x38, 0x36, 0x32, 0x33], '2c0041000f51373038363233'],
    ['none where the board refuses the question', () => null, undefined],
  ])('gives the hardware id as %s', async (_name, uid, expected) => {
    const link = await connectBoard('BTFL', { replies: [[MSP.MSP_UID, uid]] })
    adapter = link.adapter
    expect(link.vehicleInfo.firmwareType).toBe('betaflight')
    expect(link.vehicleInfo.hardwareUid).toBe(expected)
  })

  it('carries the MSP and iNav facets on an iNav board', async () => {
    adapter = new MSPAdapter()
    const info = await adapter.connect(new FakeMspBoard(identityReplies('INAV')))
    expect(info.firmwareType).toBe('inav')
    expect(adapter.facets.msp).toBe(adapter)
    expect(adapter.facets.inav).toBe(adapter)
  })

  it('carries the MSP facet and no iNav facet on a Betaflight board', async () => {
    adapter = new MSPAdapter()
    const info = await adapter.connect(new FakeMspBoard(identityReplies('BTFL')))
    expect(info.firmwareType).toBe('betaflight')
    expect(adapter.facets.msp).toBe(adapter)
    expect(adapter.facets.inav).toBeUndefined()
  })
})
