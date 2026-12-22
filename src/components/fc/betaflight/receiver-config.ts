/**
 * Betaflight receiver constants: the serial-RX provider list (MSP_RX_CONFIG
 * serialrx_provider index) and the RC-map channel names.
 *
 * @module fc/betaflight/receiver-config
 */

/** Serial-RX providers, in serialrx_provider index order. */
export const BF_SERIALRX_PROVIDERS: readonly string[] = [
  "None", "Spektrum 2048", "SBUS", "SUMD", "SUMH", "XBus Mode B", "XBus Mode B RJ01",
  "IBUS", "JetiExBus", "CRSF", "SRXL", "Custom", "FPort", "SRXL2", "GHST", "Spektrum 1024", "MAVLink",
];

/** What each place of the channel map feeds, in `rc_alias_e` order: yaw comes before throttle. */
export const RX_MAP_CHANNELS: readonly string[] = [
  "Roll", "Pitch", "Yaw", "Throttle", "AUX 1", "AUX 2", "AUX 3", "AUX 4",
];

/**
 * Whether an RC channel map assigns every input channel exactly once: a
 * permutation of 0..n-1. MSP_SET_RX_MAP stores the bytes as given, without the
 * check the CLI `map` command applies, so a duplicate would make two stick
 * functions read the same input.
 */
export function isRxMapPermutation(map: readonly number[]): boolean {
  const seen = new Array<boolean>(map.length).fill(false);
  for (const ch of map) {
    if (!Number.isInteger(ch) || ch < 0 || ch >= map.length || seen[ch]) return false;
    seen[ch] = true;
  }
  return true;
}
