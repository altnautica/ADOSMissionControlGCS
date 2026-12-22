"use client";

/**
 * @module outline/OutlineRowMenu
 * @description Right-click menu of a waypoint row in the plan outline:
 * "Resume from here…" opens the Send dialog in resume mode at that waypoint.
 * The first waypoint cannot be resumed from (the plan already starts there),
 * so its item stays focusable but unavailable, with the reason as its title.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Play } from "lucide-react";
import { ContextMenu, ContextMenuItem } from "@/components/ui/context-menu";
import { usePlannerStore } from "@/stores/planner-store";

interface OutlineRowMenuProps {
  /** Planner index of the row's waypoint. */
  index: number;
  /** Waypoints in the plan. */
  count: number;
  x: number;
  y: number;
  onClose: () => void;
}

export function OutlineRowMenu({ index, count, x, y, onClose }: OutlineRowMenuProps) {
  const t = useTranslations("planner.outline");
  return (
    <ContextMenu x={x} y={y} onClose={onClose} ariaLabel={t("rowMenu", { n: index + 1 })}>
      <ContextMenuItem
        icon={<Play size={12} aria-hidden />}
        label={t("resumeFromHere")}
        unavailableReason={index > 0 && index < count ? undefined : t("resumeFirstReason")}
        onSelect={() => {
          usePlannerStore.getState().openSendDialog({ resumeFromIndex: index });
          onClose();
        }}
      />
    </ContextMenu>
  );
}
