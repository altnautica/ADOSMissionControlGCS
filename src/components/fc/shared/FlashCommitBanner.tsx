"use client";

import { useTranslations } from "next-intl";
import { useParamRecords } from "@/hooks/use-param-records";
import { hasCriticalPending } from "@/stores/param-safety-store";
import { HardDrive, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatParamNumber } from "@/lib/protocol/param-display";
import { useFlashCommit } from "@/hooks/use-flash-commit";
import { cn } from "@/lib/utils";

export function FlashCommitBanner() {
  const t = useTranslations("fcShared");
  const records = useParamRecords();
  const { pendingWrites } = records;
  const hasCritical = hasCriticalPending(records);
  const { committing, commit } = useFlashCommit();
  const [expanded, setExpanded] = useState(false);

  const count = pendingWrites.size;
  if (count === 0) return null;

  return (
    <div className={cn(
      "mx-3 mb-2 rounded border px-3 py-2 text-xs shrink-0",
      hasCritical
        ? "border-status-error/50 bg-status-error/10 animate-pulse"
        : "border-status-warning/50 bg-status-warning/10"
    )}>
      <div className="flex items-center gap-2">
        <HardDrive size={14} className={hasCritical ? "text-status-error" : "text-status-warning"} />
        <span className="flex-1">
          {t("pendingFlashCount", { count })}
          {hasCritical && <span className="text-status-error font-medium ml-1">{t("includesCritical")}</span>}
        </span>
        <button onClick={() => setExpanded(!expanded)} className="text-text-secondary hover:text-text-primary">
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        <Button size="sm" loading={committing} onClick={commit}>{t("commitAll")}</Button>
      </div>

      {expanded && (
        <div className="mt-2 border-t border-border-default pt-2 space-y-1">
          {Array.from(pendingWrites.entries()).map(([name, info]) => (
            <div key={name} className="flex items-center gap-2 text-2xs font-mono text-text-secondary">
              <span className="text-text-primary">{name}</span>
              <span>{info.oldValue === undefined ? "—" : formatParamNumber(info.oldValue)} → {formatParamNumber(info.newValue)}</span>
              <span className="text-text-tertiary">({info.panel})</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
