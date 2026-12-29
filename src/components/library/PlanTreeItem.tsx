/**
 * @module PlanTreeItem
 * @description One plan in the library tree: name, waypoint count, distance
 * and age, with its save and menu buttons beside it. The buttons show while
 * the row is hovered or holds focus. Right-click opens the same menu.
 * @license GPL-3.0-only
 */
"use client";

import { useState, type MouseEvent } from "react";
import { useTranslations } from "next-intl";
import { Save, MoreHorizontal } from "lucide-react";
import type { SavedPlan } from "@/lib/types";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { cn } from "@/lib/utils";
import { totalDistance, timeAgo } from "@/lib/plan-library";
import { PlanContextMenu } from "./PlanContextMenu";
import { ROW_ACTION, ROW_ACTIONS } from "./row-actions";

interface PlanTreeItemProps {
  plan: SavedPlan;
  isActive: boolean;
  isDirty: boolean;
  onSelect: () => void;
  /** Save handler — shown as inline icon on active+dirty items. */
  onSave?: () => void;
  /** Called when a plan is renamed via context menu (syncs planner state for active plan). */
  onPlanRenamed?: (name: string) => void;
}

export function PlanTreeItem({ plan, isActive, isDirty, onSelect, onSave, onPlanRenamed }: PlanTreeItemProps) {
  const t = useTranslations("library");
  const fmt = useUnitFormat();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);

  const distance = totalDistance(plan.waypoints);
  const canSave = isActive && isDirty && onSave !== undefined;

  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    // A right-click on a plan inside a folder opens only the plan's menu.
    e.stopPropagation();
    setMenuAt({ x: e.clientX, y: e.clientY });
  };

  return (
    <>
      <div className="group relative" onContextMenu={openMenu}>
        <button
          type="button"
          onClick={onSelect}
          aria-current={isActive || undefined}
          className={cn(
            "flex w-full cursor-pointer flex-col rounded-md py-1.5 pl-2 text-left transition-colors duration-press focus-ring",
            // Room for the buttons only while they show (ROW_ACTIONS).
            canSave
              ? "pr-2 group-hover:pr-16 group-focus-within:pr-16 pointer-coarse:pr-16"
              : "pr-2 group-hover:pr-9 group-focus-within:pr-9 pointer-coarse:pr-9",
            isActive ? "bg-accent-primary/10" : "hover:bg-bg-tertiary",
          )}
        >
          <span className="flex w-full min-w-0 items-center gap-1.5">
            {isDirty && (
              <span
                role="img"
                aria-label={t("unsavedChanges")}
                title={t("unsavedChanges")}
                className="size-1.5 shrink-0 rounded-full bg-status-warning"
              />
            )}
            <span title={plan.name} className="truncate text-xs font-medium text-text-primary">{plan.name}</span>
          </span>
          <span className="truncate text-2xs text-text-tertiary tabular-nums">
            {[t("waypointCount", { count: plan.waypoints.length }), distance > 0 && fmt.distance(distance), timeAgo(plan.updatedAt)]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </button>
        <div className={ROW_ACTIONS}>
          {canSave && (
            <button type="button" onClick={onSave} aria-label={t("savePlan")} title={t("savePlan")} className={ROW_ACTION}>
              <Save size={14} aria-hidden />
            </button>
          )}
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={t("moreActionsFor", { name: plan.name })}
            title={t("moreActions")}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setMenuAt({ x: rect.left, y: rect.bottom });
            }}
            className={ROW_ACTION}
          >
            <MoreHorizontal size={14} aria-hidden />
          </button>
        </div>
      </div>

      {menuAt && (
        <PlanContextMenu
          planId={plan.id}
          x={menuAt.x}
          y={menuAt.y}
          onClose={() => setMenuAt(null)}
          onPlanRenamed={isActive ? onPlanRenamed : undefined}
        />
      )}
    </>
  );
}
