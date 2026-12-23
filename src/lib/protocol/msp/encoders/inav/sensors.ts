/**
 * iNav temperature sensor encoder.
 *
 * @module protocol/msp/encoders/inav/sensors
 */

import type { INavTempSensorConfigEntry } from '@/lib/protocol/types/inav';

const ENTRY_BYTES = 18;
const ADDRESS_BYTES = 8;
/** TEMPERATURE_LABEL_LEN. */
const LABEL_BYTES = 4;

/**
 * Encode MSP2_INAV_SET_TEMP_SENSOR_CONFIG (0x201D): the whole table as
 * MSP2_INAV_TEMP_SENSOR_CONFIG reports it. The FC refuses any other length.
 */
export function encodeMspINavSetTempSensorConfig(sensors: readonly INavTempSensorConfigEntry[]): Uint8Array {
  const buf = new Uint8Array(sensors.length * ENTRY_BYTES);
  const dv = new DataView(buf.buffer);
  sensors.forEach((sensor, i) => {
    const at = i * ENTRY_BYTES;
    buf[at] = sensor.type;
    for (let b = 0; b < ADDRESS_BYTES; b++) buf[at + 1 + b] = sensor.address[b] ?? 0;
    dv.setInt16(at + 9, sensor.alarmMin, true);
    dv.setInt16(at + 11, sensor.alarmMax, true);
    buf[at + 13] = sensor.osdSymbol;
    for (let b = 0; b < LABEL_BYTES; b++) buf[at + 14 + b] = sensor.label.charCodeAt(b) || 0;
  });
  return buf;
}
