"use client";

/**
 * @module fc/workbench/ChangeBar
 * @description The bar of a configuration page: its unsaved edits, and after
 * a save the flash write until the vehicle has stored everything.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChangeBar as EditsBar, type ChangeItem } from "@/components/ui/change-bar";
import { useFlashCommit } from "@/hooks/use-flash-commit";
import { useParamSafetyStore } from "@/stores/param-safety-store";

export interface PageChanges {
  count: number;
  /** What changes, for Review; a page that cannot say leaves it out. */
  items?: readonly ChangeItem[];
  save: () => void;
  discard: () => void;
  saving: boolean;
  /** Why saving is not possible now. */
  blocked?: string;
}

export function ChangeBar({ changes }: { changes?: PageChanges }) {
  const t = useTranslations("fcWorkbench");
  const unflashed = useParamSafetyStore((s) => s.pendingWrites.size);
  const { committing, commit } = useFlashCommit();
  if (changes && changes.count > 0) {
    const { save, discard, ...bar } = changes;
    return <EditsBar {...bar} onSave={save} onDiscard={discard} />;
  }
  if (unflashed === 0) return null;
  return (
    <div className="sticky bottom-0 z-10 mt-auto flex min-h-12 flex-wrap items-center gap-2 border-t border-border-default bg-bg-secondary px-4 py-2">
      <span role="status" className="mr-auto text-ui text-text-secondary">{t("notInFlash", { count: unflashed })}</span>
      <Button variant="secondary" icon={<HardDrive size={14} />} loading={committing} onClick={() => void commit()}>
        {t("writeToFlash")}
      </Button>
    </div>
  );
}
