"use client";

/**
 * @module config/BackupCard
 * @description Back up and restore everything this browser holds: flight
 * history, registries, settings and working state, optionally with telemetry
 * recordings and with the paired nodes (which carry their access keys, so
 * they are off unless the operator asks). A restore asks first and names what
 * it replaces.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, FolderInput } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingSwitch } from "@/components/ui/setting-row";
import { useToast } from "@/components/ui/toast";
import { RestoreBackupDialog } from "@/components/shared/RestoreBackupDialog";
import { exportBackup } from "@/lib/backup/exporter";
import { formatErrorMessage } from "@/lib/utils";

export function BackupCard() {
  const t = useTranslations("data.backup");
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [includeRecordings, setIncludeRecordings] = useState(false);
  const [includeNodes, setIncludeNodes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);

  async function exportNow() {
    setBusy(true);
    try {
      await exportBackup({ includeRecordings, includeNodes });
    } catch (err) {
      toast(t("exportFailed", { reason: formatErrorMessage(err) }), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={t("title")} help={t("description")}>
      <SettingSwitch label={t("includeRecordings")} checked={includeRecordings} onChange={setIncludeRecordings} />
      <SettingSwitch label={t("includeNodes")} checked={includeNodes} onChange={setIncludeNodes} />
      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        <Button className="pointer-coarse:min-h-12" icon={<Archive size={14} />} onClick={() => void exportNow()} loading={busy}>
          {t("export")}
        </Button>
        <Button variant="secondary" className="pointer-coarse:min-h-12" icon={<FolderInput size={14} />} onClick={() => fileRef.current?.click()}>
          {t("restore")}
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".zip"
        aria-label={t("restore")}
        className="hidden"
        onChange={(e) => {
          setRestoreFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <RestoreBackupDialog file={restoreFile} onClose={() => setRestoreFile(null)} />
    </Card>
  );
}
