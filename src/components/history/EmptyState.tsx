"use client";

/**
 * Empty state for the Flight logs page when no records exist, with the way to
 * get the first one in.
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { History as HistoryIcon, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImportLogModal } from "./import/ImportLogModal";

export function EmptyState() {
  const t = useTranslations("history");
  const [importOpen, setImportOpen] = useState(false);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <HistoryIcon size={24} className="text-text-tertiary" aria-hidden />
      <div>
        <h2 className="text-sm font-display font-semibold text-text-primary">{t("emptyTitle")}</h2>
        <p className="mt-1 max-w-md text-xs text-text-tertiary">{t("emptySubtitle")}</p>
      </div>
      <Button icon={<Upload size={14} />} onClick={() => setImportOpen(true)}>{t("importLogs")}</Button>
      <ImportLogModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
