/**
 * One page read at a time per flight-controller link.
 *
 * An MSP page reads several blocks in a row. When the operator moves on before
 * it finished, the next page's read waits for it, so the two never interleave
 * and a page is never built from blocks read around another page's.
 *
 * @module protocol/link-lock
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "./types";

const tails = new WeakMap<DroneProtocol, Promise<void>>();

/**
 * Run `task` once every earlier task on this link has settled. A task whose
 * page has gone (`isCurrent` returns false) by the time its turn comes is
 * skipped, so leaving a page does not leave its read queued.
 */
export function withLinkLock(
  link: DroneProtocol,
  task: () => Promise<void>,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  const previous = tails.get(link) ?? Promise.resolve();
  const run = previous.then(() => (isCurrent() ? task() : undefined));
  // A task that throws must not block the ones behind it.
  tails.set(link, run.then(() => undefined, () => undefined));
  return run;
}
