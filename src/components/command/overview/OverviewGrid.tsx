"use client";

/**
 * @module overview/OverviewGrid
 * @description Renders the rows `overviewRows` returns. Every cell stretches to
 * its row and its cards stretch to the cell, so card edges line up. The grid is
 * sized by its container (the `Page` around it), not the window: one column
 * when narrow, then two, six and twelve.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { OverviewColumn, OverviewSpan } from "./overview-rows";

/** Column classes per share of the row. At two columns a pair stacks and a
 * row of three ends on a full-width card, so no width leaves a hole. */
const SPAN_CLASS: Record<OverviewSpan, string> = {
  12: "@min-[560px]:col-span-2 @min-[900px]:col-span-6 @min-[1200px]:col-span-12",
  6: "@min-[560px]:col-span-2 @min-[900px]:col-span-3 @min-[1200px]:col-span-6",
  4: "@min-[900px]:col-span-2 @min-[1200px]:col-span-4",
  3: "@min-[900px]:col-span-3",
};

export function OverviewGrid<Id extends string>({
  rows,
  cards,
}: {
  rows: readonly (readonly OverviewColumn<Id>[])[];
  /** Called only for the cards the rows hold. */
  cards: Record<Id, () => ReactNode>;
}) {
  return (
    <div className="grid auto-rows-auto grid-cols-1 gap-3 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-6 @min-[1200px]:grid-cols-12">
      {rows.map((row) =>
        row.map((column, i) => (
          <div
            key={column.cards.join()}
            data-overview-tile={column.span}
            className={cn(
              "flex min-w-0 flex-col gap-3 empty:hidden",
              SPAN_CLASS[column.span],
              column.span === 4 && i === row.length - 1 && "@min-[560px]:col-span-2",
            )}
          >
            {column.cards.map((id) => (
              <div key={id} data-overview-card={id} className="flex min-w-0 flex-1 flex-col empty:hidden [&>*]:flex-1">
                {cards[id]()}
              </div>
            ))}
          </div>
        )),
      )}
    </div>
  );
}
