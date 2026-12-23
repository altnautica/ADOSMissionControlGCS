/**
 * Where each setting stands in MSP_OSD_CONFIG (84), and the frames that write
 * them. The reply holds three lists of unknown length (elements, statistics,
 * timers), so every place after them is found by walking it.
 *
 *   U8 flags, U8 video system, U8 units, U8 RSSI alarm, U16 capacity alarm,
 *   U8 0, U8 element count, U16 altitude alarm, U16 position per element,
 *   U8 count and U8 per statistic, U8 count and U16 per timer,
 *   U16 warnings, U8 count, U32 warnings, U8 profile count, U8 profile,
 *   U8 stick overlay, U8 and U8 camera frame, U16 link quality alarm (1.46),
 *   S16 signal alarm in dBm (1.47)
 *
 * @module protocol/msp/virtual-params/osd-layout
 */

/** The first position word; the element count stands at 7. */
const ELEMENTS = 10;

export interface OsdPlaces {
  stats: number;
  statCount: number;
  timers: number;
  timerCount: number;
  /** The 16-bit warnings word; everything after it stands at a fixed distance. */
  warnings: number;
}

export function osdPlaces(p: Uint8Array): OsdPlaces {
  const statCountAt = ELEMENTS + 2 * (p[7] ?? 0);
  const statCount = p[statCountAt] ?? 0;
  const timerCountAt = statCountAt + 1 + statCount;
  const timerCount = p[timerCountAt] ?? 0;
  return { stats: statCountAt + 1, statCount, timers: timerCountAt + 1, timerCount, warnings: timerCountAt + 1 + 2 * timerCount };
}

/** Distance of a setting from the 16-bit warnings word. */
export const AFTER_WARNINGS = { warnings: 3, profile: 8, overlay: 9, cameraWidth: 10, cameraHeight: 11, linkQuality: 12, signalDbm: 14 } as const;

/** Addresses of MSP_SET_OSD_CONFIG that are not an element. */
const GENERAL = 0xff;
const TIMER = 0xfe;
/** The screen a statistic is on; elements are on 1. */
const STATS_SCREEN = 0;

/**
 * The general settings as one frame. The firmware reads them in order and stops
 * where the frame ends, so what this release did not report is left off.
 */
function generalFrame(p: Uint8Array, { warnings }: OsdPlaces): Uint8Array {
  const at = (distance: number, length: number) => p.subarray(warnings + distance, warnings + distance + length);
  return Uint8Array.of(
    GENERAL, p[1], p[2], p[3], p[4], p[5], 0, 0, p[8], p[9],
    ...at(0, 2), ...at(AFTER_WARNINGS.warnings, 4), ...at(AFTER_WARNINGS.profile, p.length),
  );
}

/** What changed between two replies, as MSP_SET_OSD_CONFIG (85) frames. Element positions are not among it. */
export function osdFrames(before: Uint8Array, after: Uint8Array): Uint8Array[] {
  const places = osdPlaces(after);
  const frames: Uint8Array[] = [];
  const general = generalFrame(after, places);
  const was = generalFrame(before, places);
  if (general.some((byte, i) => byte !== was[i])) frames.push(general);
  for (let i = 0; i < places.timerCount; i++) {
    const at = places.timers + 2 * i;
    if (before[at] !== after[at] || before[at + 1] !== after[at + 1]) frames.push(Uint8Array.of(TIMER, i, after[at], after[at + 1]));
  }
  for (let i = 0; i < places.statCount; i++) {
    const at = places.stats + i;
    if (before[at] !== after[at]) frames.push(Uint8Array.of(i, after[at], 0, STATS_SCREEN));
  }
  return frames;
}
