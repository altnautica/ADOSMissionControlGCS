"use client";

/**
 * @module shared/FoldPanel
 * @description The side panel of a fleet board: it stretches to the table
 * beside it, and folds to its title when the operator wants the room.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function FoldPanel({
  title,
  note,
  icon: Icon,
  open,
  onToggle,
  toggleLabel,
  actions,
  className,
  bodyClassName,
  testId,
  children,
}: {
  title: string;
  /** A short fact beside the title. */
  note?: string;
  icon: LucideIcon;
  open: boolean;
  onToggle: () => void;
  toggleLabel: string;
  /** Controls before the fold button. */
  actions?: ReactNode;
  /** The panel's width while open. */
  className?: string;
  bodyClassName?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <aside
      data-testid={testId}
      className={cn(
        "flex min-w-0 shrink-0 flex-col rounded-lg border border-border-default bg-bg-secondary",
        open ? className : "self-start",
      )}
    >
      <div className="flex min-h-9 items-center justify-between gap-3 px-3 py-1">
        <h2 className="flex min-w-0 items-center gap-1.5 text-ui font-medium text-text-primary">
          <Icon size={14} className="shrink-0 text-text-tertiary" aria-hidden />
          <span className="truncate">{title}</span>
          {note && <span className="shrink-0 text-2xs font-normal text-text-tertiary tabular-nums">{note}</span>}
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="flex h-7 items-center gap-1 rounded-md px-1.5 text-2xs text-text-tertiary transition-colors duration-press ease-out hover:text-text-primary focus-ring"
          >
            {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
            {toggleLabel}
          </button>
        </div>
      </div>
      {open && <div className={cn("min-h-0 px-3 pb-3", bodyClassName)}>{children}</div>}
    </aside>
  );
}
