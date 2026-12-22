"use client";

/**
 * @module ui/card
 * @description The one surface dashboard and settings content sits on. It
 * fills its grid cell, so neighbours in a row always end on the same line, and
 * it owns the states a card can be in: loading, stale and empty read the same
 * everywhere.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { LucideIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { HelpTip } from "./help-tip";

export type CardState = "ready" | "loading" | "stale" | "empty";

interface CardProps {
  title?: string;
  icon?: LucideIcon;
  /** Right end of the title row: a chip, a menu, a small action. */
  trailing?: ReactNode;
  /** Explanation shown behind an info icon beside the title. */
  help?: ReactNode;
  /** `stale` keeps the last content, dimmed and marked; `loading` and `empty` replace it. */
  state?: CardState;
  /** Shown when `state` is `empty`. */
  emptyText?: string;
  padding?: boolean;
  className?: string;
  /** Classes for the content box, e.g. a grid. */
  bodyClassName?: string;
  children?: ReactNode;
  onClick?: () => void;
  /** Accessible name for the activatable form. Falls back to `title`.
   * Supply it when a clickable card carries no `title`, because a screen
   * reader would otherwise announce the whole card body as the name. */
  clickLabel?: string;
}

export function Card({
  title,
  icon: Icon,
  trailing,
  help,
  state = "ready",
  emptyText,
  padding = true,
  className,
  bodyClassName,
  children,
  onClick,
  clickLabel,
}: CardProps) {
  const t = useTranslations("ui.card");
  const interactive = Boolean(onClick);
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Only the card's own press: Enter on a button inside it is that button's.
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    onClick?.();
  };
  const hasHeader = Boolean(title || trailing);

  return (
    <div
      className={cn(
        "flex h-full min-w-0 flex-col rounded-lg border border-border-default bg-bg-secondary",
        interactive &&
          "cursor-pointer transition-colors duration-press ease-out hover:border-border-strong focus-ring",
        className,
      )}
      onClick={onClick}
      role={interactive ? "button" : title ? "group" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={interactive ? handleKeyDown : undefined}
      aria-label={interactive ? (clickLabel ?? title) : title}
      aria-busy={state === "loading" || undefined}
      data-state={state}
    >
      {hasHeader && (
        <div className="flex min-h-9 shrink-0 items-center gap-2 px-3 pt-2">
          {Icon && <Icon size={14} className="shrink-0 text-text-tertiary" aria-hidden />}
          {title && <h3 className="min-w-0 truncate text-ui font-medium text-text-primary">{title}</h3>}
          {help && title && <HelpTip subject={title}>{help}</HelpTip>}
          {(trailing || state === "stale") && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {state === "stale" && (
                <span className="rounded-sm bg-status-warning/10 px-1.5 py-0.5 text-2xs text-status-warning">
                  {t("stale")}
                </span>
              )}
              {trailing}
            </div>
          )}
        </div>
      )}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          padding && (hasHeader ? "px-3 pt-1.5 pb-3" : "p-3"),
          state === "stale" && "opacity-60",
          (state === "ready" || state === "stale") && bodyClassName,
        )}
      >
        {state === "loading" ? (
          <CardSkeleton label={t("loading")} />
        ) : state === "empty" ? (
          <p className="m-auto max-w-prose py-4 text-center text-xs text-text-tertiary">
            {emptyText ?? t("empty")}
          </p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

function CardSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2 py-1">
      {["w-3/4", "w-1/2", "w-2/3"].map((width) => (
        <div key={width} className={cn("h-3 animate-pulse rounded-sm bg-bg-tertiary", width)} />
      ))}
    </div>
  );
}
