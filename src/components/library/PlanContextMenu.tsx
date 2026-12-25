/**
 * @module PlanContextMenu
 * @description Right-click context menu for plans: Rename, Duplicate, Move, Export, Delete.
 * Uses current planner waypoints (not stale stored data) when exporting the active plan.
 * Delete asks for confirmation first; deleting the active plan empties the whole
 * workspace (waypoints, fence, rally points, POIs).
 * @license GPL-3.0-only
 */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Trash2, FileDown, Pencil, FolderInput, FolderX, Folder } from "lucide-react";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { useMissionStore } from "@/stores/mission-store";
import { planWireSettings } from "@/stores/mission-transfer";
import { useSimulationStore } from "@/stores/simulation-store";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ContextMenu, ContextMenuDivider, ContextMenuItem } from "@/components/ui/context-menu";
import { currentExportOptions } from "@/lib/mission-io";
import { exportWaypointsFormat, exportQGCPlan } from "@/lib/mission-io-formats";
import { capturePlanExtras, clearPlanWorkspace } from "@/lib/plan-workspace";
import { missionWireWaypoints } from "@/lib/mission-upload";
import { MenuNameField } from "./MenuNameField";

interface PlanContextMenuProps {
  planId: string;
  x: number;
  y: number;
  onClose: () => void;
  /** Called when the active plan is renamed — syncs planner missionName state. */
  onPlanRenamed?: (name: string) => void;
}

export function PlanContextMenu({ planId, x, y, onClose, onPlanRenamed }: PlanContextMenuProps) {
  const t = useTranslations("library");
  const { toast } = useToast();
  const plan = usePlanLibraryStore((s) => s.plans.find((p) => p.id === planId));
  const folders = usePlanLibraryStore((s) => s.folders);
  const isActivePlan = usePlanLibraryStore((s) => s.activePlanId === planId);
  const { deletePlan, duplicatePlan, updatePlanName, movePlan } = usePlanLibraryStore.getState();
  const [view, setView] = useState<"menu" | "rename" | "move" | "delete">("menu");

  if (!plan) return null;

  /** Run an action, say what it did and close the menu. */
  const finish = (action: () => void, message: string, status: "info" | "success" = "info") => {
    action();
    toast(message, status);
    onClose();
  };

  // The active plan exports what the editor holds, any other plan its saved
  // copy; either way with its transit legs, which interchange files cannot
  // express any other way.
  const exportedWaypoints = () => {
    const mission = useMissionStore.getState();
    return isActivePlan
      ? missionWireWaypoints(mission.waypoints, planWireSettings(mission))
      : missionWireWaypoints(plan.waypoints, {
          transitAltM: plan.settings?.transitAltM ?? null,
          homeGroundElevation: plan.settings?.plannedHome?.groundAmsl,
          vehicleClass: plan.settings?.vehicle?.vehicleClass,
        });
  };
  const exportOptions = () => currentExportOptions(isActivePlan ? undefined : plan.settings ?? {});

  if (view === "delete") {
    return (
      <ConfirmDialog
        open
        title={plan.name}
        message={t("deleteConfirm")}
        confirmLabel={t("delete")}
        variant="danger"
        onConfirm={() =>
          finish(() => {
            deletePlan(planId);
            if (!isActivePlan) return;
            clearPlanWorkspace();
            useSimulationStore.getState().reset();
          }, t("planDeleted"))
        }
        onCancel={onClose}
      />
    );
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose} ariaLabel={plan.name}>
      {view === "rename" && (
        <MenuNameField
          name={plan.name}
          label={t("planName")}
          onCancel={onClose}
          onCommit={(name) =>
            finish(() => {
              updatePlanName(planId, name);
              if (isActivePlan) onPlanRenamed?.(name);
            }, t("planRenamed"))
          }
        />
      )}
      {view === "move" && (
        <>
          <ContextMenuItem
            icon={<FolderX size={14} />}
            label={t("noFolder")}
            disabled={plan.folderId === null}
            onSelect={() => finish(() => movePlan(planId, null), t("planMoved"))}
          />
          <ContextMenuDivider />
          {folders.map((folder) => (
            <ContextMenuItem
              key={folder.id}
              icon={<Folder size={14} />}
              label={folder.name}
              disabled={plan.folderId === folder.id}
              onSelect={() => finish(() => movePlan(planId, folder.id), t("planMoved"))}
            />
          ))}
        </>
      )}
      {view === "menu" && (
        <>
          <ContextMenuItem icon={<Pencil size={14} />} label={t("rename")} onSelect={() => setView("rename")} />
          <ContextMenuItem
            icon={<Copy size={14} />}
            label={t("duplicate")}
            onSelect={() => finish(() => duplicatePlan(planId), t("planDuplicated"))}
          />
          {folders.length > 0 && (
            <ContextMenuItem icon={<FolderInput size={14} />} label={t("moveTo")} onSelect={() => setView("move")} />
          )}
          <ContextMenuDivider />
          <ContextMenuItem
            icon={<FileDown size={14} />}
            label={t("exportWaypoints")}
            onSelect={() =>
              finish(
                () => exportWaypointsFormat(exportedWaypoints(), plan.name, exportOptions()),
                t("exportedWaypoints"),
                "success",
              )
            }
          />
          <ContextMenuItem
            icon={<FileDown size={14} />}
            label={t("exportPlanFile")}
            onSelect={() =>
              finish(() => {
                // Route and fence/rally come from the same place, so a file
                // never mixes the editor's plan with the saved copy.
                const extras = isActivePlan ? capturePlanExtras() : { geofence: plan.geofence, rally: plan.rally };
                exportQGCPlan(exportedWaypoints(), plan.name, extras, exportOptions());
              }, t("exportedPlan"), "success")
            }
          />
          <ContextMenuDivider />
          <ContextMenuItem danger icon={<Trash2 size={14} />} label={t("delete")} onSelect={() => setView("delete")} />
        </>
      )}
    </ContextMenu>
  );
}
