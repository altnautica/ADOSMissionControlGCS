"use client";

/**
 * @module hooks/use-poll
 * @description Poll while mounted, on the shared loop of `lib/poll`. A new `fn`
 * starts over with a round at once, so memoize it on what it reads.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { startPoll, type PollOptions } from "@/lib/poll";

export function usePoll({
  fn,
  intervalMs,
  hiddenIntervalMs,
  enabled = true,
}: PollOptions & { enabled?: boolean }): void {
  useEffect(
    () => (enabled ? startPoll({ fn, intervalMs, hiddenIntervalMs }) : undefined),
    [fn, intervalMs, hiddenIntervalMs, enabled],
  );
}
