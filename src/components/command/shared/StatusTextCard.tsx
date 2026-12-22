"use client";

/**
 * @module StatusTextCard
 * @description The flight controller's last few status messages, from the log
 * the shell keeps for every connected drone, so messages that arrived before
 * this page opened are here too. The Logs tab has the rest.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ScrollText } from "lucide-react";
import type { StatusLevel } from "@/lib/status-level";
import { Card } from "@/components/ui/card";
import { StatusDot } from "@/components/ui/status-dot";
import { useDroneStatusLog } from "@/stores/drone-status-log-store";

const MAX_LINES = 6;

/** MAVLink SEVERITY (0 emergency … 7 debug) → status dot level. */
function severityLevel(sev: number): StatusLevel {
  if (sev <= 2) return "critical";
  if (sev === 3) return "serious";
  if (sev === 4) return "warning";
  return "offline";
}

export function StatusTextCard({ droneId }: { droneId: string }) {
  const t = useTranslations("nodeConsole");
  const lines = useDroneStatusLog(droneId).slice(-MAX_LINES);
  return (
    <Card
      title={t("statusText.title")}
      icon={ScrollText}
      state={lines.length === 0 ? "empty" : "ready"}
      emptyText={t("statusText.empty")}
    >
      <ul className="flex flex-col gap-1">
        {lines.map((line) => (
          <li key={line.id} className="flex items-start gap-1.5">
            <StatusDot status={severityLevel(line.severity)} size="xs" className="mt-1.5" />
            <span className="min-w-0 break-words font-mono text-2xs text-text-secondary">{line.text}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
