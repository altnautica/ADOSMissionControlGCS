/**
 * MSP connect handshake: identify the flight controller and read the mode
 * and receiver configuration the adapter needs before it starts polling.
 *
 * @module protocol/msp-adapter/handshake
 */

import { isMspRefusal, type MspSerialQueue } from '../msp/msp-serial-queue'
import { MSP, FEATURE_FLAG } from '../msp/msp-constants'
import { parseModeRanges, type ModeRange } from '../msp/msp-mode-map'
import { decodeMspBoardInfo, decodeMspFeatureConfig } from '../msp/msp-decoders-status'
import { SettingsClient } from '../msp/settings'
import { hardwareUidHex } from '../hardware-uid'
import { inavGetMixerConfig } from './inav/mixer'
import { mspGetBoxIds } from './ranges'

/** Three U32 of the processor's id; later firmware may send more. */
const UID_BYTES = 12

function u8(buf: Uint8Array, offset: number): number { return buf[offset] }

/** What the handshake learned about the connected flight controller. */
export interface MspFcIdentity {
  apiVersionMajor: number
  apiVersionMinor: number
  variantStr: string
  firmwareVersionString: string
  boardInfo: ReturnType<typeof decodeMspBoardInfo>
  /** The processor's own id as hex; undefined on a board that does not report it. */
  hardwareUid?: string
  boxIds: number[]
  /** Null when the flight controller did not give them. */
  modeRanges: ModeRange[] | null
  /** True only when the FC's receiver provider is MSP. */
  rxMspEnabled: boolean
  /** iNav's `flyingPlatformType_e`; null on other firmware and on a build that does not report it. */
  platformType: number | null
}

/**
 * What kind of aircraft an iNav board flies. It decides which gains and limits
 * the operator is shown, so a lost reply fails the connect instead of guessing.
 */
async function readPlatformType(queue: MspSerialQueue): Promise<number | null> {
  try {
    return (await inavGetMixerConfig(queue)).platformType
  } catch (err) {
    if (isMspRefusal(err)) return null
    throw err
  }
}

/** Betaflight picks its receiver with a feature bit. */
async function hasMspReceiverFeature(queue: MspSerialQueue): Promise<boolean> {
  const { payload } = await queue.send(MSP.MSP_FEATURE_CONFIG)
  if (payload.length < 4) return false
  const { featureMask } = decodeMspFeatureConfig(new DataView(payload.buffer, payload.byteOffset, payload.byteLength))
  return ((featureMask >>> FEATURE_FLAG.RX_MSP) & 1) === 1
}

/** iNav picks it with a setting, and names the choices itself. */
async function isMspReceiver(queue: MspSerialQueue): Promise<boolean> {
  const { value, min, enumValues } = await new SettingsClient(queue).getInfo('receiver_type')
  return value !== undefined && enumValues?.[value - min] === 'MSP'
}

export async function mspIdentify(queue: MspSerialQueue): Promise<MspFcIdentity> {
  const apiVersionFrame = await queue.send(MSP.MSP_API_VERSION)
  const apiVersionMajor = u8(apiVersionFrame.payload, 1)
  const apiVersionMinor = u8(apiVersionFrame.payload, 2)

  const variantFrame = await queue.send(MSP.MSP_FC_VARIANT)
  const variantStr = String.fromCharCode(...variantFrame.payload)

  const versionFrame = await queue.send(MSP.MSP_FC_VERSION)
  const vP = versionFrame.payload
  const firmwareVersionString = `${variantStr} ${u8(vP, 0)}.${u8(vP, 1)}.${u8(vP, 2)} (MSP API ${apiVersionMajor}.${apiVersionMinor})`

  const boardInfoFrame = await queue.send(MSP.MSP_BOARD_INFO)
  const boardInfo = decodeMspBoardInfo(new DataView(boardInfoFrame.payload.buffer, boardInfoFrame.payload.byteOffset, boardInfoFrame.payload.byteLength))

  let hardwareUid: string | undefined
  try {
    hardwareUid = hardwareUidHex((await queue.send(MSP.MSP_UID)).payload.subarray(0, UID_BYTES))
  } catch { /* not reported */ }

  const boxIds = await mspGetBoxIds(queue, variantStr.trim() === 'BTFL')

  let modeRanges: ModeRange[] | null = null
  try {
    const modeRangesFrame = await queue.send(MSP.MSP_MODE_RANGES)
    modeRanges = parseModeRanges(modeRangesFrame.payload)
  } catch { /* the RC override stays blocked until they are read */ }

  const isInav = variantStr.trim() === 'INAV'
  // MSP_SET_RAW_RC only reaches rcData[] when the receiver provider is MSP.
  // With any other receiver the FC parses the frame and discards it, so an
  // override that reported success would be describing nothing. A feature
  // word we could not read is not evidence either way, so it reads as off.
  let rxMspEnabled = false
  try {
    rxMspEnabled = isInav ? await isMspReceiver(queue) : await hasMspReceiverFeature(queue)
  } catch { rxMspEnabled = false }

  const platformType = isInav ? await readPlatformType(queue) : null

  return { apiVersionMajor, apiVersionMinor, variantStr, firmwareVersionString, boardInfo, hardwareUid, boxIds, modeRanges, rxMspEnabled, platformType }
}
