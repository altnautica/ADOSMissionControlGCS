"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface CalibrationDiffTableProps {
  calDiff: Array<{ name: string; before: number; after: number }>;
  calDiffType: string;
  onDismiss: () => void;
}

export function CalibrationDiffTable({ calDiff, calDiffType, onDismiss }: CalibrationDiffTableProps) {
  const tl = useTranslations("fcPanels.calibrationDiffTable");
  if (!calDiff || calDiff.length === 0 || !calDiffType) return null;

  return (
    <Card
      title={tl("title", { kind: calDiffType })}
      help={tl("parametersChangedDuringCalibration")}
      trailing={<Button variant="ghost" size="sm" onClick={onDismiss}>{tl("dismiss")}</Button>}
      className="h-auto"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-xs font-mono">
          <thead>
            <tr className="text-text-tertiary">
              <th className="text-left px-1 py-0.5">{tl("parameter")}</th>
              <th className="text-right px-1 py-0.5">{tl("before")}</th>
              <th className="text-right px-1 py-0.5">{tl("after")}</th>
              <th className="text-right px-1 py-0.5">{tl("change")}</th>
            </tr>
          </thead>
          <tbody>
            {calDiff.map((d) => {
              const change = d.after - d.before;
              return (
                <tr key={d.name} className="border-t border-border-default/50">
                  <td className="text-left px-1 py-0.5 text-text-secondary">{d.name}</td>
                  <td className="text-right px-1 py-0.5 text-text-tertiary">{d.before.toFixed(4)}</td>
                  <td className="text-right px-1 py-0.5 text-text-primary">{d.after.toFixed(4)}</td>
                  <td className={cn(
                    "text-right px-1 py-0.5",
                    change > 0 ? "text-status-success" : change < 0 ? "text-status-warning" : "text-text-tertiary"
                  )}>
                    {change > 0 ? "+" : ""}{change.toFixed(4)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
