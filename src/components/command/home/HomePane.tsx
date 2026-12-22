"use client";

/**
 * @module home/HomePane
 * @description One framed view: its name (a picker when the node has more than
 * two), its own tools, swap with the other pane, and expand to the whole page.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ArrowLeftRight, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { HomeContext, HomeView } from "./types";

/** A card that is the whole content gives up its own frame for the pane's. */
export const FRAMELESS_CARD = "[&>[data-state]]:rounded-none [&>[data-state]]:border-0";

export function HomePane({ view, views, home, expanded, onPick, onSwap, onExpand, className }: {
  view: HomeView;
  views: readonly HomeView[];
  home: HomeContext;
  expanded: boolean;
  onPick: (id: string) => void;
  /** Absent when there is no other pane to swap with. */
  onSwap?: () => void;
  onExpand: () => void;
  className?: string;
}) {
  const t = useTranslations("nodeHome");
  const name = t(`modules.${view.id}`);
  const Icon = view.icon;
  return (
    <section
      aria-label={name}
      data-view={view.id}
      className={cn("flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border-default bg-bg-secondary", className)}
    >
      <header className="flex h-9 flex-none items-center gap-1 border-b border-border-default pl-3 pr-1">
        <Icon size={14} className="flex-none text-text-tertiary" aria-hidden />
        <div className="min-w-0 flex-1">
          {views.length > 2 ? (
            <div className="max-w-44">
              <Select
                compact
                ariaLabel={t("pickView")}
                value={view.id}
                options={views.map((v) => ({ value: v.id, label: t(`modules.${v.id}`) }))}
                onChange={onPick}
              />
            </div>
          ) : (
            <h2 className="truncate pl-1 text-xs font-medium text-text-secondary">{name}</h2>
          )}
        </div>
        {view.tools?.(home)}
        {onSwap && !expanded && (
          <Button variant="ghost" size="icon" icon={<ArrowLeftRight size={14} aria-hidden />} aria-label={t("swap")} title={t("swap")} onClick={onSwap} />
        )}
        <Button
          variant="ghost"
          size="icon"
          icon={expanded ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
          aria-label={t(expanded ? "restore" : "expand")}
          title={t(expanded ? "restore" : "expand")}
          onClick={onExpand}
        />
      </header>
      <div className={cn("relative min-h-0 flex-1", !view.bleed && cn("overflow-y-auto", FRAMELESS_CARD))}>{view.render(home)}</div>
    </section>
  );
}
