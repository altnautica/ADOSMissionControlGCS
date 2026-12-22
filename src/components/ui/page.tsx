"use client";

/**
 * @module ui/page
 * @description The body of a settings or detail page: one padding and one
 * width rule. Both variants are container-sized, so a page beside an open side
 * panel lays out for the space it has. `form` is a card grid that becomes two
 * columns from 900 px; `wide` hands the full width to its content.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { HelpTip } from "./help-tip";

interface PageProps {
  variant?: "form" | "wide";
  title?: string;
  /** Explanation behind an info icon beside the title. */
  help?: ReactNode;
  /** Right end of the title row. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Makes a card in a `form` page span both columns. */
export const PAGE_FULL = "@min-[900px]:col-span-2";

export function Page({ variant = "form", title, help, actions, children, className }: PageProps) {
  return (
    <div className="@container flex min-h-full w-full min-w-0 flex-col gap-3 p-4">
      {(title || actions) && (
        <header className="flex min-h-8 items-center gap-2">
          {title && <h1 className="min-w-0 truncate text-base font-semibold text-text-primary">{title}</h1>}
          {title && help && <HelpTip subject={title}>{help}</HelpTip>}
          {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {variant === "form" ? (
        <div className={cn("grid items-start gap-3 @min-[900px]:grid-cols-2", className)}>{children}</div>
      ) : (
        <div className={cn("flex min-h-0 flex-1 flex-col gap-3", className)}>{children}</div>
      )}
    </div>
  );
}
