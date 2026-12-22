"use client";

/**
 * @module cockpit/flight/BannerColumn
 * @description The one column every flight-screen banner stacks in: top
 * centre, under the follow strip (or the top bar), between the side columns
 * (`flowColumn`). While the follow waiting prompt shows it starts below the
 * prompt. The banners are laid out, never placed on their own, so none can
 * cover another; the CSS `order` classes below fix who comes first whatever
 * order they mount in.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";

import { useFlightGrid } from "./flight-context";
import { flowColumn } from "./flight-grid";
import { useFollowPromptEdge } from "./follow-prompt-edge";

/** Space between two stacked banners, and below the follow prompt. */
const STACK_GAP_PX = 8;

/** Who comes first in the column: a frozen picture, then the countdowns that
 *  end in a manoeuvre (they carry buttons, so nothing pushes them about),
 *  then the critical alerts, then the handover and stick notices. */
export const BANNER_ORDER = {
  frozen: "order-1",
  countdown: "order-2",
  alerts: "order-3",
  flow: "order-4",
} as const;

export function BannerColumn({ children }: { children: ReactNode }) {
  const col = flowColumn(useFlightGrid());
  const promptBottom = useFollowPromptEdge((s) => s.bottomPx);
  return (
    <div
      data-testid="banner-column"
      className="pointer-events-none absolute z-[45] flex flex-col items-center"
      style={{
        left: col.x,
        top: promptBottom === null ? col.y : Math.max(col.y, promptBottom + STACK_GAP_PX),
        width: col.w,
        gap: STACK_GAP_PX,
      }}
    >
      {children}
    </div>
  );
}
