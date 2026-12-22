/**
 * @module PlanLibraryHeader
 * @description Header bar for the flight plan library: title, new folder, new plan, collapse.
 * Owns the inline new-folder creation input (self-contained via the library store).
 * @license GPL-3.0-only
 */
"use client";

import { useState, useRef, useCallback } from "react";
import { useTranslations } from "next-intl";
import { Plus, FolderPlus, ChevronLeft } from "lucide-react";
import { usePlanLibraryStore } from "@/stores/plan-library-store";
import { ROW_ACTION } from "./row-actions";

interface PlanLibraryHeaderProps {
  onNew: () => void;
  onCollapse: () => void;
}

export function PlanLibraryHeader({ onNew, onCollapse }: PlanLibraryHeaderProps) {
  const t = useTranslations("library");
  const createFolder = usePlanLibraryStore((s) => s.createFolder);
  const toggleFolder = usePlanLibraryStore((s) => s.toggleFolder);

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const startCreate = useCallback(() => {
    setName("");
    setCreating(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const confirmCreate = useCallback(() => {
    const trimmed = name.trim();
    if (trimmed) {
      const id = createFolder(trimmed);
      // Expand the freshly-created folder so it is visible immediately.
      toggleFolder(id);
    }
    setCreating(false);
    setName("");
  }, [name, createFolder, toggleFolder]);

  const cancelCreate = useCallback(() => {
    setCreating(false);
    setName("");
  }, []);

  return (
    <div className="flex h-10 items-center justify-between pr-1.5 pl-3 border-b border-border-default">
      {creating ? (
        <input
          ref={inputRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") confirmCreate();
            if (e.key === "Escape") cancelCreate();
          }}
          onBlur={confirmCreate}
          placeholder={t("folderName")}
          aria-label={t("folderName")}
          className="flex-1 min-w-0 mr-2 h-7 rounded-md px-2 text-xs bg-bg-tertiary border border-border-default text-text-primary focus-ring"
        />
      ) : (
        <span className="text-xs font-medium text-text-primary">
          {t("title")}
        </span>
      )}
      <div className="flex items-center gap-1 shrink-0">
        <button type="button" onClick={startCreate} aria-label={t("newFolder")} title={t("newFolder")} className={ROW_ACTION}>
          <FolderPlus size={14} aria-hidden />
        </button>
        <button type="button" onClick={onNew} aria-label={t("newPlan")} title={t("newPlan")} className={ROW_ACTION}>
          <Plus size={14} aria-hidden />
        </button>
        <button type="button" onClick={onCollapse} aria-label={t("collapsePanel")} title={t("collapsePanel")} className={ROW_ACTION}>
          <ChevronLeft size={14} aria-hidden />
        </button>
      </div>
    </div>
  );
}
