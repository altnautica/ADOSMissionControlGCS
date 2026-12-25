/**
 * @module fc/session/redial
 * @description The one redial policy for a flight-controller link: a try, then
 * another {@link REDIAL_MS} after each failure, for as long as the caller's
 * window lasts.
 * @license GPL-3.0-only
 */

/** Gap between a failed dial and the next, and between a drop and its first redial. */
export const REDIAL_MS = 3_000;

export interface RedialOptions {
  /** Wait before the first attempt. */
  after?: number;
  /** How long to go on trying. Without it there is no end. */
  windowMs?: number;
  /** Every attempt within the window failed. */
  onGiveUp?: () => void;
}

/**
 * Run `attempt` until it resolves true. Returns the cancel, after which no
 * attempt starts; one in flight reads it through its argument.
 */
export function redial(
  attempt: (cancelled: () => boolean) => Promise<boolean>,
  { after = 0, windowMs = Infinity, onGiveUp }: RedialOptions = {},
): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giveUpAt = Date.now() + windowMs;
  const run = async (): Promise<void> => {
    if ((await attempt(() => cancelled)) || cancelled) return;
    if (Date.now() >= giveUpAt) onGiveUp?.();
    else timer = setTimeout(() => void run(), REDIAL_MS);
  };
  if (after > 0) timer = setTimeout(() => void run(), after);
  else void run();
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
