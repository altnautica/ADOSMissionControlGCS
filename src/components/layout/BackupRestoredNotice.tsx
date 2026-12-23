"use client";

/**
 * @module layout/BackupRestoredNotice
 * @description Says "Backup restored" once, after the reload that a restore
 * ends with. Renders nothing itself.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { takeBackupRestored } from "@/lib/backup/restored-flag";

export function BackupRestoredNotice(): null {
  const t = useTranslations("restoreBackup");
  const { toast } = useToast();
  useEffect(() => {
    if (takeBackupRestored()) toast(t("restored"), "success");
  }, [toast, t]);
  return null;
}
