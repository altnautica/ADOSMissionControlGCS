"use client";

/**
 * @module overview/OverviewGrid
 * @description Renders the rows `overviewRows` returns. Two cards in a row end
 * on the same line. The grid is sized by its container (the `Page` around it),
 * not the window: a pair sits side by side only where both have the width.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { OverviewRow, SystemCard } from "./overview-rows";

export function OverviewGrid({
  rows,
  cards,
}: {
  rows: readonly OverviewRow[];
  /** Called only for the cards the rows hold. */
  cards: Record<SystemCard, () => ReactNode>;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 @min-[900px]:grid-cols-2">
      {rows.map((row) =>
        row.map(
          (id) =>
            id && (
              <div
                key={id}
                data-overview-card={id}
                className={cn("flex min-w-0 flex-col empty:hidden [&>*]:flex-1", !row[1] && "@min-[900px]:col-span-2")}
              >
                {cards[id]()}
              </div>
            ),
        ),
      )}
    </div>
  );
}
