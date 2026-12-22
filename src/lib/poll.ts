/**
 * @module lib/poll
 * @description The one polling loop. A round never overlaps the one before it,
 * a hidden page polls slowly or not at all, and a page that comes back into
 * view reads at once instead of showing what it knew when it was hidden.
 * @license GPL-3.0-only
 */

export interface PollOptions {
  /** One round. `signal` aborts when the poll stops: drop the answer then. */
  fn: (signal: AbortSignal) => unknown;
  /** Time between the starts of two rounds; a slower round delays the next. */
  intervalMs: number;
  /** The interval while the page is hidden. Omit to pause. */
  hiddenIntervalMs?: number;
}

/** Start polling, first round now. Returns the stop function. */
export function startPoll({ fn, intervalMs, hiddenIntervalMs }: PollOptions): () => void {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let startedAt = 0;

  const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

  const schedule = () => {
    clearTimeout(timer);
    if (abort.signal.aborted || running) return;
    const interval = isHidden() ? hiddenIntervalMs : intervalMs;
    if (interval === undefined) return;
    timer = setTimeout(round, Math.max(0, startedAt + interval - Date.now()));
  };

  async function round() {
    clearTimeout(timer);
    if (running || abort.signal.aborted) return;
    running = true;
    startedAt = Date.now();
    try {
      await fn(abort.signal);
    } catch (err) {
      console.warn("[poll] round failed", err);
    } finally {
      running = false;
      schedule();
    }
  }

  const onVisibility = () => {
    if (isHidden()) schedule();
    else void round();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
  if (isHidden() && hiddenIntervalMs === undefined) startedAt = Date.now();
  else void round();

  return () => {
    abort.abort();
    clearTimeout(timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
  };
}
