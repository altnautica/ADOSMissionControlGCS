/**
 * A repeating timer that keeps its rate while the page is hidden.
 *
 * A browser slows a hidden page's own timers to about one per minute. A
 * vehicle counts our heartbeat to decide whether the ground station is gone,
 * so a page timer would let a tab that is only in the background trip the
 * ground-station-loss failsafe in flight. A dedicated Worker's timers are not
 * slowed with the page, and its messages arrive as ordinary tasks.
 *
 * @module protocol/mavlink-adapter/heartbeat-timer
 * @license GPL-3.0-only
 */

/** The rate a GCS heartbeat is expected at. */
export const HEARTBEAT_INTERVAL_MS = 1000;

/**
 * Call `onBeat` on the main thread every `intervalMs` until the returned stop
 * function runs. Falls back to a page timer where no Worker exists, and when
 * the worker script cannot be loaded (a tab left open across an update).
 */
export function startHeartbeatTimer(
  onBeat: () => void,
  intervalMs: number = HEARTBEAT_INTERVAL_MS,
): () => void {
  let pageTimer: ReturnType<typeof setInterval> | null = null;
  let worker: Worker | null = null;
  const fallBackToPageTimer = () => {
    worker?.terminate();
    worker = null;
    pageTimer ??= setInterval(onBeat, intervalMs);
  };

  if (typeof Worker === "undefined") {
    fallBackToPageTimer();
  } else {
    worker = new Worker(new URL("./heartbeat-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = onBeat;
    worker.onerror = fallBackToPageTimer;
    worker.postMessage(intervalMs);
  }

  return () => {
    if (pageTimer !== null) clearInterval(pageTimer);
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      worker = null;
    }
  };
}
