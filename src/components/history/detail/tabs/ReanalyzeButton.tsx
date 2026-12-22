"use client";

/**
 * Runs the flight analyzer over the stored recording again, or says why it
 * cannot.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FlightRecord } from "@/lib/types";
import { useReanalysis } from "./use-reanalysis";

export function ReanalyzeButton({ record, label }: { record: FlightRecord; label: string }) {
  const t = useTranslations("history.analysisTab");
  const { running, recordingMissing, failed, run } = useReanalysis(record);
  if (recordingMissing) return <p className="text-xs text-text-tertiary">{t("theTelemetryRecordingForThis")}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        className="self-start"
        icon={<RefreshCcw size={14} />}
        loading={running}
        onClick={() => void run()}
      >
        {label}
      </Button>
      {failed && <p role="alert" className="text-xs text-status-error">{t("failed")}</p>}
    </div>
  );
}
