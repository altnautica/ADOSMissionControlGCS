/**
 * @module video/page-clock
 * @description The page's own epoch timeline: `performance.timeOrigin` plus a
 * `performance.now()` reading. Frame metadata is stamped on that timeline, so
 * the drone clock offset is measured on it too. `Date.now()` can step away
 * from it when the computer's clock is corrected after the page loads.
 *
 * @license GPL-3.0-only
 */

/** Unix epoch milliseconds of a `performance.now()` reading. */
export function pageEpochMs(monotonicMs: number = performance.now()): number {
  return performance.timeOrigin + monotonicMs;
}
