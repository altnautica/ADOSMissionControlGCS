/**
 * @module video/popout
 * @description A drone's video in a window of its own (`/popout/<deviceId>`).
 * The window finds the drone's ground station by itself, so it survives a
 * reload and the closing of the page that opened it.
 * @license GPL-3.0-only
 */

const POPOUT_PREFIX = "/popout/";

/** Whether `pathname` is a video window, which draws no app shell. */
export function isPopoutPath(pathname: string | null): boolean {
  return pathname?.startsWith(POPOUT_PREFIX) === true;
}

/** Open the drone's video window, or bring back the one already open for it. */
export function openVideoPopout(deviceId: string): void {
  const id = encodeURIComponent(deviceId);
  window.open(`${POPOUT_PREFIX}${id}`, `ados-video-${id}`, "popup,width=960,height=576")?.focus();
}
