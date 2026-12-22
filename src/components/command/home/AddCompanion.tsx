"use client";

/**
 * @module home/AddCompanion
 * @description The Agent panel of a bare flight controller: it is complete on
 * its own, and this explains what a companion computer adds.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { usePairDialogStore } from "@/stores/pair-dialog-store";

export function AddCompanion() {
  const t = useTranslations("nodeConsole.companionCta");
  const openDialog = usePairDialogStore((s) => s.openDialog);
  return (
    <div className="flex h-full flex-col items-start justify-center gap-2 rounded-lg border border-dashed border-border-default p-4">
      <h3 className="text-ui font-medium text-text-primary">{t("title")}</h3>
      <p className="max-w-prose text-xs text-text-secondary">{t("body")}</p>
      <Button size="sm" variant="secondary" onClick={() => openDialog()}>
        {t("action")}
      </Button>
    </div>
  );
}
