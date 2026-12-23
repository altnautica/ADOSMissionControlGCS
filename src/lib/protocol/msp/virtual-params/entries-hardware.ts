/**
 * Virtual-parameter definitions for how the vehicle is put together: the frame,
 * how board and compass are mounted, the battery sensors, stick dead bands,
 * the signal strength channel and what each channel does without a signal.
 *
 * @module protocol/msp/virtual-params/entries-hardware
 */

import {
  MSP_BOARD_ALIGNMENT_CONFIG, MSP_SET_BOARD_ALIGNMENT_CONFIG,
  MSP_CURRENT_METER_CONFIG, MSP_SET_CURRENT_METER_CONFIG,
  MSP_MIXER_CONFIG, MSP_SET_MIXER_CONFIG,
  MSP_RC_DEADBAND, MSP_SET_RC_DEADBAND,
  MSP_RSSI_CONFIG, MSP_SET_RSSI_CONFIG,
  MSP_RXFAIL_CONFIG, MSP_SET_RXFAIL_CONFIG,
  MSP_SENSOR_ALIGNMENT, MSP_SET_SENSOR_ALIGNMENT,
  MSP_VOLTAGE_METER_CONFIG, MSP_SET_VOLTAGE_METER_CONFIG,
  s16Param, u16Param, u8Param,
  type VirtualParamDef,
} from "./types";

/** Betaflight 2025.12. */
const API_2025_12 = 47;

/** MAX_SUPPORTED_RC_CHANNEL_COUNT. */
export const BF_RC_CHANNELS = 18;

/** MSP_SENSOR_ALIGNMENT: the write lacks the byte at 3, so what follows stands one earlier in it. */
const compassTurn = (readOffset: number, axis: string): VirtualParamDef => ({
  ...s16Param(MSP_SENSOR_ALIGNMENT, MSP_SET_SENSOR_ALIGNMENT, readOffset, `Compass ${axis}`, -3600, 3600),
  encode: u16Param(MSP_SENSOR_ALIGNMENT, MSP_SET_SENSOR_ALIGNMENT, readOffset, readOffset - 1).encode,
  since: API_2025_12,
});

export const entries: Array<[string, VirtualParamDef]> = [
  // `mixerMode_e`, then the yaw reversal.
  ["BF_MIXER", u8Param(MSP_MIXER_CONFIG, MSP_SET_MIXER_CONFIG, 0, 0, "Frame", 1, 27)],
  ["BF_MIXER_YAW_REVERSED", u8Param(MSP_MIXER_CONFIG, MSP_SET_MIXER_CONFIG, 1, 1, "Yaw motors reversed", 0, 1)],

  ["BF_ALIGN_BOARD_ROLL", s16Param(MSP_BOARD_ALIGNMENT_CONFIG, MSP_SET_BOARD_ALIGNMENT_CONFIG, 0, "Board roll", -180, 360)],
  ["BF_ALIGN_BOARD_PITCH", s16Param(MSP_BOARD_ALIGNMENT_CONFIG, MSP_SET_BOARD_ALIGNMENT_CONFIG, 2, "Board pitch", -180, 360)],
  ["BF_ALIGN_BOARD_YAW", s16Param(MSP_BOARD_ALIGNMENT_CONFIG, MSP_SET_BOARD_ALIGNMENT_CONFIG, 4, "Board yaw", -180, 360)],
  ["BF_ALIGN_MAG", u8Param(MSP_SENSOR_ALIGNMENT, MSP_SET_SENSOR_ALIGNMENT, 2, 2, "Compass orientation", 0, 9)],
  ["BF_ALIGN_MAG_ROLL", compassTurn(5, "roll")],
  ["BF_ALIGN_MAG_PITCH", compassTurn(7, "pitch")],
  ["BF_ALIGN_MAG_YAW", compassTurn(9, "yaw")],

  // A count, then per meter its length, id, type and values. The first voltage meter reads the
  // battery; the current meters are the sensor on the board and the one worked out from throttle.
  ["BF_VBAT_SCALE", u8Param(MSP_VOLTAGE_METER_CONFIG, MSP_SET_VOLTAGE_METER_CONFIG, 4, 4, "Voltage scale", 0, 255)],
  ["BF_VBAT_DIVIDER", u8Param(MSP_VOLTAGE_METER_CONFIG, MSP_SET_VOLTAGE_METER_CONFIG, 5, 5, "Voltage divider", 1, 255)],
  ["BF_VBAT_MULTIPLIER", u8Param(MSP_VOLTAGE_METER_CONFIG, MSP_SET_VOLTAGE_METER_CONFIG, 6, 6, "Voltage multiplier", 1, 255)],
  ["BF_CURRENT_SCALE", s16Param(MSP_CURRENT_METER_CONFIG, MSP_SET_CURRENT_METER_CONFIG, 4, "Current scale", -16000, 16000)],
  ["BF_CURRENT_OFFSET", s16Param(MSP_CURRENT_METER_CONFIG, MSP_SET_CURRENT_METER_CONFIG, 6, "Current offset", -32000, 32000)],
  ["BF_VIRTUAL_CURRENT_SCALE", s16Param(MSP_CURRENT_METER_CONFIG, MSP_SET_CURRENT_METER_CONFIG, 11, "Estimated current scale", -16000, 16000)],
  ["BF_VIRTUAL_CURRENT_OFFSET", s16Param(MSP_CURRENT_METER_CONFIG, MSP_SET_CURRENT_METER_CONFIG, 13, "Estimated current offset", 0, 16000)],

  ["BF_RC_DEADBAND", u8Param(MSP_RC_DEADBAND, MSP_SET_RC_DEADBAND, 0, 0, "Roll and pitch dead band", 0, 32)],
  ["BF_RC_YAW_DEADBAND", u8Param(MSP_RC_DEADBAND, MSP_SET_RC_DEADBAND, 1, 1, "Yaw dead band", 0, 100)],
  // Older releases kept a height hold dead band here that nothing read.
  ["BF_POSHOLD_DEADBAND", { ...u8Param(MSP_RC_DEADBAND, MSP_SET_RC_DEADBAND, 2, 2, "Position hold dead band", 0, 50), since: API_2025_12 }],
  ["BF_3D_DEADBAND_THROTTLE", u16Param(MSP_RC_DEADBAND, MSP_SET_RC_DEADBAND, 3, 3, "3D mode throttle dead band", 1, 100)],
  ["BF_RSSI_CHANNEL", u8Param(MSP_RSSI_CONFIG, MSP_SET_RSSI_CONFIG, 0, 0, "Signal strength channel", 0, BF_RC_CHANNELS)],

  // U8 mode and U16 pulse per channel the receiver has.
  ...Array.from({ length: BF_RC_CHANNELS }, (_, i): Array<[string, VirtualParamDef]> => [
    [`BF_RXFAIL${i + 1}_MODE`, u8Param(MSP_RXFAIL_CONFIG, MSP_SET_RXFAIL_CONFIG, 3 * i, 3 * i, `Channel ${i + 1} without a signal`, 0, 2)],
    [`BF_RXFAIL${i + 1}_PULSE`, u16Param(MSP_RXFAIL_CONFIG, MSP_SET_RXFAIL_CONFIG, 3 * i + 1, 3 * i + 1, `Channel ${i + 1} pulse without a signal`, 750, 2250)],
  ]).flat(),
];
