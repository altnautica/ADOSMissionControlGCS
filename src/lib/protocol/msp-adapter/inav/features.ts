/**
 * iNav's feature mask (MSP_FEATURE, MSP_SET_FEATURE): one bit per part of the
 * firmware that can be switched off. Read once when the board starts.
 *
 * @module protocol/msp-adapter/inav/features
 */

import type { CommandResult } from '../../types'
import type { MspSerialQueue } from '../../msp/msp-serial-queue'
import { formatErrorMessage } from '@/lib/utils'
import { MSP } from '../../msp/msp-constants'
import { decodeMspFeatureConfig } from '../../msp/msp-decoders-status'
import { encodeMspSetFeatureConfig } from '../../msp/encoders/config'
import { NOT_CONNECTED, dv } from './helpers'

export async function inavGetFeatures(queue: MspSerialQueue | null): Promise<number> {
  if (!queue) throw new Error('Not connected')
  return decodeMspFeatureConfig(dv((await queue.send(MSP.MSP_FEATURE_CONFIG)).payload)).featureMask
}

export async function inavSetFeatures(queue: MspSerialQueue | null, mask: number): Promise<CommandResult> {
  if (!queue) return NOT_CONNECTED
  try {
    await queue.send(MSP.MSP_SET_FEATURE_CONFIG, encodeMspSetFeatureConfig(mask))
    return { success: true, resultCode: 0, message: 'Features written' }
  } catch (err) {
    return { success: false, resultCode: -1, message: formatErrorMessage(err) }
  }
}
