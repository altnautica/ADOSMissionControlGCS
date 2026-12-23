"use client";

/**
 * @module fc/shared/SaveQuestionDialog
 * @description Shows the question a save of the open page waits for. The page
 * shell mounts it; closing the page answers no.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";

export function SaveQuestionDialog() {
  const t = useTranslations("fcWorkbench");
  const message = useSaveQuestionStore((s) => s.message);
  const answer = useSaveQuestionStore((s) => s.answer);
  useEffect(() => () => useSaveQuestionStore.getState().answer(false), []);
  return (
    <ConfirmDialog
      open={message !== null}
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
      title={t("saveQuestion")}
      message={message ?? ""}
      confirmLabel={t("saveConfirmed")}
      variant="danger"
    />
  );
}
