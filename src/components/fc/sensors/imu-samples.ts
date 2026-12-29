/**
 * @module fc/sensors/imu-samples
 * @description Motion sensor readings in the units they are shown in.
 * @license GPL-3.0-only
 */

import type { RawImuCallback, ScaledImuCallback } from "@/lib/protocol/types/callbacks";
import type { FirmwareType } from "@/lib/protocol/types";

/** One reading: deg/s, m/s² and milligauss, or the units `mspImuUnits` names. */
export interface ImuSample {
  timestamp: number;
  xgyro: number;
  ygyro: number;
  zgyro: number;
  xacc: number;
  yacc: number;
  zacc: number;
  xmag: number;
  ymag: number;
  zmag: number;
}

const STANDARD_GRAVITY = 9.80665;
const MRAD_TO_DEG = 180 / Math.PI / 1000;
const MG_TO_MS2 = STANDARD_GRAVITY / 1000;

/** SCALED_IMU, _IMU2 or _IMU3: acceleration in mG, rate in mrad/s, field in mgauss. */
export function imuSampleFromScaled(d: Parameters<ScaledImuCallback>[0]): ImuSample {
  return {
    timestamp: d.timestamp,
    xgyro: d.xgyro * MRAD_TO_DEG,
    ygyro: d.ygyro * MRAD_TO_DEG,
    zgyro: d.zgyro * MRAD_TO_DEG,
    xacc: d.xacc * MG_TO_MS2,
    yacc: d.yacc * MG_TO_MS2,
    zacc: d.zacc * MG_TO_MS2,
    xmag: d.xmag,
    ymag: d.ymag,
    zmag: d.zmag,
  };
}

/** iNav sends acceleration as 1/512 of standard gravity. */
const INAV_ACC_TO_MS2 = STANDARD_GRAVITY / 512;

/** What an MSP link sends in other units than a scaled one: sensor counts, whose size depends on the chip. */
export function mspImuUnits(firmware: FirmwareType): { gyro?: string; accel?: string; mag?: string } {
  return firmware === "inav" ? { mag: "LSB" } : { accel: "LSB", mag: "LSB" };
}

/** MSP_RAW_IMU: rate in deg/s on both firmwares, the compass in counts, acceleration in counts on Betaflight. */
export function imuSampleFromMsp(d: Parameters<RawImuCallback>[0], firmware: FirmwareType): ImuSample {
  const acc = firmware === "inav" ? INAV_ACC_TO_MS2 : 1;
  return {
    timestamp: d.timestamp,
    xgyro: d.xgyro,
    ygyro: d.ygyro,
    zgyro: d.zgyro,
    xacc: d.xacc * acc,
    yacc: d.yacc * acc,
    zacc: d.zacc * acc,
    xmag: d.xmag,
    ymag: d.ymag,
    zmag: d.zmag,
  };
}
