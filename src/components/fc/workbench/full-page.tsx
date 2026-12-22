"use client";

/**
 * @module fc/workbench/full-page
 * @description Pieces of a full-width tool: the box its list scrolls in, and
 * what it shows before there is anything in that list, with the page or button
 * that brings something.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { guardLeave } from "@/stores/dirty-panels-store";
import { useFcNavStore } from "./nav-store";

/**
 * The rest of the page, for lists that scroll on their own. Taken out of the
 * flow, so however long a list gets it never makes the page longer.
 */
export function FillPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="relative min-h-96 flex-1">
      <div className={cn("absolute inset-0 flex flex-col gap-3", className)}>{children}</div>
    </div>
  );
}

/** A list inside `FillPage`. */
export const LIST_BOX = "min-h-0 flex-1 basis-0 overflow-auto rounded-lg border border-border-default bg-bg-secondary";

/** A list table with a head that stays; right-aligned numbers opt in per cell. */
export const LIST_TABLE =
  "w-full text-xs [&_td]:px-3 [&_td]:py-1.5 [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-bg-tertiary [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_th]:text-text-tertiary [&_tbody_tr]:border-b [&_tbody_tr]:border-border-default/60";

export function EmptyNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="m-auto flex flex-col items-center gap-3 px-4 py-12 text-center text-ui text-text-secondary">
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Opens another configuration page. */
export function OpenPage({ id, children }: { id: string; children: ReactNode }) {
  return <Button variant="secondary" onClick={() => guardLeave(() => useFcNavStore.getState().open(id))}>{children}</Button>;
}
