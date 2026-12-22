/**
 * @module PlanTree
 * @description Renders the plan library as a list with folder grouping.
 * @license GPL-3.0-only
 */
"use client";

import type { SavedPlan, PlanFolder } from "@/lib/types";
import { PlanTreeFolder } from "./PlanTreeFolder";
import { PlanTreeItem } from "./PlanTreeItem";

interface PlanTreeProps {
  plans: SavedPlan[];
  folders: PlanFolder[];
  activePlanId: string | null;
  isDirty: boolean;
  onSelect: (planId: string) => void;
  /** Save handler for inline save button on active+dirty items. */
  onSave?: () => void;
  /** Called when a plan is renamed via context menu (syncs planner state for active plan). */
  onPlanRenamed?: (name: string) => void;
}

export function PlanTree({
  plans,
  folders,
  activePlanId,
  isDirty,
  onSelect,
  onSave,
  onPlanRenamed,
}: PlanTreeProps) {
  const inFolder = (folderId: string | null) => plans.filter((p) => (p.folderId ?? null) === folderId);

  const items = (folderId: string | null) =>
    inFolder(folderId).map((plan) => {
      const isActive = plan.id === activePlanId;
      return (
        <PlanTreeItem
          key={plan.id}
          plan={plan}
          isActive={isActive}
          isDirty={isActive && isDirty}
          onSelect={() => onSelect(plan.id)}
          onSave={isActive ? onSave : undefined}
          onPlanRenamed={isActive ? onPlanRenamed : undefined}
        />
      );
    });

  return (
    <div className="flex flex-col gap-0.5 p-2">
      {[...folders]
        .sort((a, b) => a.order - b.order)
        .map((folder) => (
          <PlanTreeFolder key={folder.id} folder={folder} count={inFolder(folder.id).length}>
            {items(folder.id)}
          </PlanTreeFolder>
        ))}
      {items(null)}
    </div>
  );
}
