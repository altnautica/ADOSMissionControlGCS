"use client";

/**
 * Analysis tab — auto-detected anomaly flags + health summary.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import type { FlightRecord } from "@/lib/types";
import { useFindingText } from "../../use-finding-text";
import { ReanalyzeButton } from "./ReanalyzeButton";
import { SEVERITY_VARIANT } from "./severity";

export function AnalysisTab({ record }: { record: FlightRecord }) {
  const tq = useTranslations("history.analysisTab");
  const tSeverity = useTranslations("history.severity");
  const findings = useFindingText();
  const flags = record.flags ?? [];
  const health = record.health ?? {};
  const hasHealth = Object.values(health).some((v) => v !== undefined);

  return (
    <div className="@container flex flex-col gap-3">
      {record.recordingId && <ReanalyzeButton record={record} label={tq("runAgain")} />}
      <Card title={tq("healthSummary")} className="h-auto">
        {hasHealth ? (
          <div className="grid grid-cols-2 gap-2 @min-[640px]:grid-cols-4">
            <Stat surface="inset" label={tq("avgSats")} value={health.avgSatellites} />
            <Stat surface="inset" label={tq("avgHDOP")} value={health.avgHdop} />
            <Stat surface="inset" label={tq("maxVibRMS")} value={health.maxVibrationRms} unit="m/s²" />
            <Stat surface="inset" label={tq("batteryUsed")} value={health.batteryHealthPct} unit="%" />
          </div>
        ) : (
          <p className="text-xs text-text-tertiary">{tq("noHealthStatsYet")}</p>
        )}
      </Card>

      <Card title={tq("flags")} className="h-auto">
        {flags.length === 0 ? (
          // A flight whose analysis never ran is stored with an empty list too.
          <p className="text-xs text-text-tertiary">{tq(hasHealth ? "noFlags" : "notAnalyzed")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-default">
            {flags.map((f, i) => {
              const { message, suggestion } = findings.flag(f);
              return (
                <li key={`${f.type}-${i}`} className="flex items-start gap-3 py-2 text-xs">
                  <Badge variant={SEVERITY_VARIANT[f.severity]} size="sm" className="shrink-0">
                    {tSeverity(f.severity)}
                  </Badge>
                  <div className="min-w-0">
                    <p className="text-text-primary">{message}</p>
                    {suggestion && <p className="text-text-tertiary">{suggestion}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
