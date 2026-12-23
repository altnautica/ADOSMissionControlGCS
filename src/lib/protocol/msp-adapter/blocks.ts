/**
 * Betaflight's configuration messages as the parameters over them read and
 * write them. One message holds many parameters, so a page asks for it once;
 * the copy is good only for as long as a page takes to open, since a switch,
 * the command line or the EEPROM write can change what is behind it.
 *
 * @module protocol/msp-adapter/blocks
 */

import { MSP } from '../msp/msp-constants'
import { decodeMspStatusEx } from '../msp/msp-decoders-status'
import type { MspSerialQueue } from '../msp/msp-serial-queue'
import { assertProfile } from '../msp/profile-guard'
import type { ProfileKind } from '../msp/virtual-params/types'

/** The time a page takes to ask for all its parameters. */
const MAX_AGE_MS = 2000

/** The messages whose reply follows the profile in use, wholly or in part. */
const PROFILE_OF: Partial<Record<number, ProfileKind>> = {
  [MSP.MSP_PID]: 'pid',
  [MSP.MSP_PID_ADVANCED]: 'pid',
  [MSP.MSP_FILTER_CONFIG]: 'pid',
  [MSP.MSP_SIMPLIFIED_TUNING]: 'pid',
  [MSP.MSP_RC_TUNING]: 'rate',
}

export class MspBlocks {
  private held = new Map<number, { payload: Uint8Array; at: number }>()
  private reads = new Map<number, Promise<Uint8Array>>()
  /** The profile each message was last read under. */
  private readUnder = new Map<number, number>()

  constructor(private readonly queue: MspSerialQueue) {}

  /** `fresh` asks the flight controller itself. Reads of one message at one time share its reply. */
  async read(cmd: number, fresh = false): Promise<Uint8Array> {
    const running = this.reads.get(cmd)
    if (running) return running
    const held = this.held.get(cmd)
    if (!fresh && held && Date.now() - held.at < MAX_AGE_MS) return held.payload
    const read = this.fetch(cmd).finally(() => { this.reads.delete(cmd) })
    this.reads.set(cmd, read)
    return read
  }

  private async fetch(cmd: number): Promise<Uint8Array> {
    const kind = PROFILE_OF[cmd]
    // Asked first: a switch between the two then reads as a change, never as none.
    const profile = kind && await this.activeProfile(kind)
    this.held.delete(cmd)
    const { payload } = await this.queue.send(cmd)
    this.held.set(cmd, { payload, at: Date.now() })
    if (profile !== undefined) this.readUnder.set(cmd, profile)
    return payload
  }

  private async activeProfile(kind: ProfileKind): Promise<number> {
    const { payload } = await this.queue.send(MSP.MSP_STATUS_EX)
    const status = decodeMspStatusEx(new DataView(payload.buffer, payload.byteOffset, payload.byteLength))
    return kind === 'pid' ? status.currentProfile : status.rateProfile
  }

  /** Throws when the vehicle left the profile this message was last read under. */
  async assertProfile(cmd: number, kind: ProfileKind): Promise<void> {
    assertProfile(this.readUnder.get(cmd), await this.activeProfile(kind))
  }

  /** What the flight controller holds now, to build a write on. The profile it is read under is not remembered. */
  async base(cmd: number): Promise<Uint8Array> {
    this.held.delete(cmd)
    return (await this.queue.send(cmd)).payload
  }

  /** The reply to a read-back after a write. */
  hold(cmd: number, payload: Uint8Array): void {
    this.held.set(cmd, { payload, at: Date.now() })
  }

  /** Forget the replies: something else may have changed the configuration. */
  clear(): void {
    this.held.clear()
  }
}
