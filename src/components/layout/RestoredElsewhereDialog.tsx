"use client";

/**
 * @module layout/RestoredElsewhereDialog
 * @description Another window of the app restored a backup. This window still
 * shows the data from before and no longer saves, so the only way on is to
 * reload it.
 * @license GPL-3.0-only
 */

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { subscribeRestoredElsewhere, wasRestoredElsewhere } from "@/lib/storage/restore-channel";
import { useShellModalsAllowed } from "@/hooks/use-shell-modals-allowed";

export function RestoredElsewhereDialog() {
  const t = useTranslations("restoreBackup");
  const restored = useSyncExternalStore(subscribeRestoredElsewhere, wasRestoredElsewhere, () => false);
  // Never over a flight: it waits, and this window goes on without saving.
  const allowed = useShellModalsAllowed();
  if (!restored || !allowed) return null;
  return (
    <Modal
      open
      onClose={() => {}}
      closeBlocked
      disableBackdropClose
      size="sm"
      title={t("elsewhereTitle")}
      footer={<Button autoFocus onClick={() => window.location.reload()}>{t("reload")}</Button>}
    >
      <p className="text-sm text-text-secondary">{t("elsewhereMessage")}</p>
    </Modal>
  );
}
