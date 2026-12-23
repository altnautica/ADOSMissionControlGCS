"use client";

/**
 * @module fc/shared/SaveQuestionDialog
 * @description Shows the question a save of the open page waits for. The page
 * shell mounts it; closing the page answers no.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { useSaveQuestionStore, type OutOfRangeValue } from "@/stores/param-save-question-store";

export function SaveQuestionDialog() {
  const t = useTranslations("fcWorkbench");
  const question = useSaveQuestionStore((s) => s.question);
  const answer = useSaveQuestionStore((s) => s.answer);
  useEffect(() => () => useSaveQuestionStore.getState().answer(false), []);
  if (question?.kind === "range") return <OutOfRangeDialog values={question.values} onAnswer={answer} />;
  return (
    <ConfirmDialog
      open={question !== null}
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
      title={t("saveQuestion")}
      message={question?.message ?? ""}
      confirmLabel={t("saveConfirmed")}
      variant="danger"
    />
  );
}

function OutOfRangeDialog({ values, onAnswer }: { values: readonly OutOfRangeValue[]; onAnswer: (save: boolean) => void }) {
  const t = useTranslations("fcWorkbench");
  const back = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open
      onClose={() => onAnswer(false)}
      title={t("outOfRangeTitle")}
      role="alertdialog"
      initialFocusRef={back}
      size="sm"
      footer={
        <>
          <Button ref={back} variant="ghost" onClick={() => onAnswer(false)}>{t("goBack")}</Button>
          <Button variant="danger" onClick={() => onAnswer(true)}>{t("saveAnyway")}</Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">{t("outOfRangeMessage", { count: values.length })}</p>
      <ul className="mt-3 flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto text-xs">
        {values.map(({ name, label, value, min, max }) => (
          <li key={name} title={name} className="text-text-tertiary">
            {t.rich("outOfRangeValue", {
              label, value, min, max,
              strong: (text) => <span className="text-text-primary">{text}</span>,
            })}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
