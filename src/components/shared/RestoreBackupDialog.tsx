"use client";

/**
 * @module shared/RestoreBackupDialog
 * @description Asks before a backup file is restored, naming what it replaces
 * and what it merges. A clean restore reloads the app at once, a partial one
 * after its errors were read, and one that failed outright changes nothing.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { importBackup, type ImportResult } from "@/lib/backup/importer";
import { markBackupRestored } from "@/lib/backup/restored-flag";
import { formatErrorMessage } from "@/lib/utils";

interface RestoreBackupDialogProps {
  /** The chosen backup; the dialog is open while one is set. */
  file: File | null;
  onClose: () => void;
  onReload?: () => void;
}

export function RestoreBackupDialog({ file, ...rest }: RestoreBackupDialogProps) {
  return file ? <RestoreDialogBody key={`${file.name}-${file.lastModified}`} file={file} {...rest} /> : null;
}

function RestoreDialogBody({
  file,
  onClose,
  onReload = () => window.location.reload(),
}: RestoreBackupDialogProps & { file: File }) {
  const t = useTranslations("restoreBackup");
  const tCommon = useTranslations("common");
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const restore = async () => {
    setBusy(true);
    try {
      const restored = await importBackup(file);
      if (restored.changed && restored.errors.length === 0) {
        markBackupRestored();
        onReload();
        return;
      }
      setResult(restored);
      setBusy(false);
    } catch (err) {
      setError(formatErrorMessage(err));
      setBusy(false);
    }
  };

  // Restored in part: the errors are read first, then the only way on is the
  // reload, because nothing is saved until then.
  const changed = result?.changed ?? false;
  const errors = result?.errors ?? (error ? [error] : []);
  const finished = result !== null || error !== null;

  return (
    <Modal
      open
      onClose={onClose}
      title={t("title")}
      size="sm"
      role={finished ? "dialog" : "alertdialog"}
      initialFocusRef={cancelRef}
      closeBlocked={busy || changed}
      footer={
        <>
          {!changed && (
            <Button ref={cancelRef} variant="ghost" onClick={onClose} disabled={busy}>
              {finished ? tCommon("close") : tCommon("cancel")}
            </Button>
          )}
          {!finished && (
            <Button variant="danger" loading={busy} onClick={() => void restore()}>
              {t("confirm")}
            </Button>
          )}
          {changed && <Button autoFocus onClick={onReload}>{t("reload")}</Button>}
        </>
      }
    >
      {!finished ? (
        <div className="flex flex-col gap-3 text-xs text-text-secondary">
          <p className="truncate font-mono text-text-primary" title={file.name}>{file.name}</p>
          <div>
            <p className="font-medium text-text-primary">{t("replaces")}</p>
            <p>{t("replacesList")}</p>
          </div>
          <div>
            <p className="font-medium text-text-primary">{t("merges")}</p>
            <p>{t("mergesList")}</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-xs text-text-secondary">
          <p>
            {changed && result
              ? t("done", { stores: result.storesRestored, records: result.recordsMerged })
              : t("nothingRestored")}
          </p>
          {errors.length > 0 && (
            <ul role="alert" className="max-h-40 list-disc overflow-y-auto pl-4 text-status-error">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
