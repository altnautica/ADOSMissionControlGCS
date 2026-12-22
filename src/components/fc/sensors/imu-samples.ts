/**
 * @module fc/sensors/imu-samples
 * @description Motion sensor readings in the units they are shown in.
 * @license GPL-3.0-only
 */

import type { ScaledImuCallback } from "@/lib/protocol/types/callbacks";

/** One reading: deg/s, m/s² and milligauss. */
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
