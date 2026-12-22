"use client";

/**
 * @module hooks/use-link-read
 * @description Reads a page's own configuration block when the page opens and
 * again when the selected drone changes, for pages that keep their own state
 * instead of using `usePanelParams` or `useSettingsParams`. Reads on one link
 * run one page at a time.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef } from "react";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { withLinkLock } from "@/lib/protocol/link-lock";

export interface LinkReadContext {
  /** The page asked for this read by opening, not the operator: succeed quietly. */
  auto: boolean;
  /** False once the page closed or shows another drone: drop the result. */
  isCurrent: () => boolean;
}

/**
 * @param read the page's read; it reports its own errors.
 * @param auto false skips the read on open (edits are kept, a read would replace something).
 * @returns the read for the page's Read button.
 */
export function useLinkRead(
  read: (ctx: LinkReadContext) => Promise<void>,
  auto = true,
): () => Promise<void> {
  const protocol = useDroneManager(selectSelectedProtocol);
  const readRef = useRef(read);
  const autoRef = useRef(auto);
  useEffect(() => {
    readRef.current = read;
    autoRef.current = auto;
  });
  // Bumped when the page closes or the link changes.
  const session = useRef(0);

  const run = useCallback((isAuto: boolean): Promise<void> => {
    const started = session.current;
    const ctx = { auto: isAuto, isCurrent: () => session.current === started };
    if (!protocol) return readRef.current(ctx);
    return withLinkLock(protocol, () => readRef.current(ctx), ctx.isCurrent);
  }, [protocol]);

  useEffect(() => {
    if (protocol && autoRef.current) void run(true);
    return () => { session.current += 1; };
  }, [protocol, run]);

  return useCallback(() => run(false), [run]);
}
