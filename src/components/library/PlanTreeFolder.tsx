/**
 * @module PlanTreeFolder
 * @description Expandable folder of the plan tree, with its rename and delete
 * menu. Deleting a folder keeps its plans, and asks first when it holds any.
 * @license GPL-3.0-only
 */
"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, Folder, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { PlanFolder } from "@/lib/types";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ContextMenu, ContextMenuDivider, ContextMenuItem } from "@/components/ui/context-menu";
import { useToast } from "@/components/ui/toast";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { MenuNameField } from "./MenuNameField";
import { ROW_ACTION, ROW_ACTIONS } from "./row-actions";

interface PlanTreeFolderProps {
  folder: PlanFolder;
  count: number;
  children: ReactNode;
}

export function PlanTreeFolder({ folder, count, children }: PlanTreeFolderProps) {
  const t = useTranslations("library");
  const { toast } = useToast();
  const expanded = usePlanLibraryStore((s) => s.expandedFolders.includes(folder.id));
  const { toggleFolder, renameFolder, deleteFolder } = usePlanLibraryStore.getState();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const closeMenu = () => {
    setMenuAt(null);
    setRenaming(false);
  };
  const remove = () => {
    deleteFolder(folder.id);
    setConfirmDelete(false);
    toast(t("folderDeleted"), "info");
  };

  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <div>
      <div
        className="group relative"
        onContextMenu={(e) => {
          e.preventDefault();
          setMenuAt({ x: e.clientX, y: e.clientY });
        }}
      >
        <button
          type="button"
          onClick={() => toggleFolder(folder.id)}
          aria-expanded={expanded}
          className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-md pr-9 pl-2 text-left transition-colors duration-press hover:bg-bg-tertiary focus-ring"
        >
          <Chevron size={12} aria-hidden className="shrink-0 text-text-tertiary" />
          <Folder size={14} aria-hidden className="shrink-0 text-text-secondary" />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-text-primary">{folder.name}</span>
          <span className="text-2xs text-text-tertiary tabular-nums">{count}</span>
        </button>
        <div className={ROW_ACTIONS}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={t("moreActionsFor", { name: folder.name })}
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
      {expanded && <div className="ml-4 flex flex-col gap-0.5">{children}</div>}

      {menuAt && (
        <ContextMenu x={menuAt.x} y={menuAt.y} onClose={closeMenu} ariaLabel={folder.name}>
          {renaming ? (
            <MenuNameField
              name={folder.name}
              label={t("folderName")}
              onCancel={closeMenu}
              onCommit={(name) => {
                renameFolder(folder.id, name);
                toast(t("folderRenamed"), "info");
                closeMenu();
              }}
            />
          ) : (
            <>
              <ContextMenuItem icon={<Pencil size={14} />} label={t("rename")} onSelect={() => setRenaming(true)} />
              <ContextMenuDivider />
              <ContextMenuItem
                danger
                icon={<Trash2 size={14} />}
                label={t("delete")}
                onSelect={() => {
                  closeMenu();
                  if (count > 0) setConfirmDelete(true);
                  else remove();
                }}
              />
            </>
          )}
        </ContextMenu>
      )}
      <ConfirmDialog
        open={confirmDelete}
        title={folder.name}
        message={t("deleteFolderConfirm", { count })}
        confirmLabel={t("delete")}
        variant="danger"
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
