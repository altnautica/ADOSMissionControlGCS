/**
 * @module fc/receiver/rssi
 * @description Signal strength bytes from a receiver or a telemetry radio.
 * They run 0-254 on the device's own scale, not in dBm.
 * @license GPL-3.0-only
 */

/** The device does not measure this value. */
export const NOT_MEASURED = 255;

/** A byte as it was reported, or null when the device does not measure it. */
export const deviceLevel = (value: number): number | null => (value === NOT_MEASURED ? null : value);

/** Signal strength as a percentage of the device scale, or null when not measured. */
export function rssiPercent(rssi: number): number | null {
  const level = deviceLevel(rssi);
  return level === null ? null : Math.min(100, Math.max(0, (level / 254) * 100));
}
