"use client";

/**
 * Events tab — timeline of auto-detected flight events from the analyzer.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { FlightRecord } from "@/lib/types";
import { useFindingText } from "../../use-finding-text";
import { ReanalyzeButton } from "./ReanalyzeButton";
import { SEVERITY_VARIANT } from "./severity";

function fmtOffset(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function EventsTab({ record }: { record: FlightRecord }) {
  const tq = useTranslations("history.eventsTab");
  const tSeverity = useTranslations("history.severity");
  const findings = useFindingText();
  const events = [...(record.events ?? [])].sort((a, b) => a.t - b.t);

  return (
    <Card title={tq("events")} className="h-auto">
      {events.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-text-tertiary">{tq("noEventsForThisFlight")}</p>
          {record.recordingId && <ReanalyzeButton record={record} label={tq("run")} />}
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border-default text-xs">
          {events.map((e, i) => (
            <li key={`${e.type}-${i}`} className="flex items-center gap-3 py-1.5">
              <span className="w-12 shrink-0 font-mono text-text-tertiary tabular-nums">{fmtOffset(e.t)}</span>
              <span className="min-w-0 flex-1 text-text-primary">{findings.event(e)}</span>
              {e.severity !== "info" && (
                <Badge variant={SEVERITY_VARIANT[e.severity]} size="sm">{tSeverity(e.severity)}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
