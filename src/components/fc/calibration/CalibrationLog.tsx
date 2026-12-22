"use client";

import { useTranslations } from "next-intl";
import { useRef, useEffect } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { type CalibrationLogEntry, SEVERITY_COLORS } from "./calibration-types";

export function CalibrationLog({
  logEntries,
  onClear,
}: {
  logEntries: CalibrationLogEntry[];
  onClear: () => void;
}) {
  const tr = useTranslations("fcPanels.calibrationLog");
  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = logContainerRef.current;
    if (!container) return;
    // Scroll only the log container, never the parent page/layout.
    container.scrollTop = container.scrollHeight;
  }, [logEntries]);

  return (
    <Card
      title={tr("calibrationLog")}
      trailing={
        <Button variant="ghost" size="icon" onClick={onClear} aria-label={tr("clearLog")} title={tr("clearLog")}>
          <Trash2 size={14} />
        </Button>
      }
      className="h-auto"
    >
      <div ref={logContainerRef} className="max-h-64 space-y-0.5 overflow-y-auto overscroll-contain font-mono text-2xs">
        {logEntries.map((entry, i) => (
              <div key={i} className="flex gap-2">
                <span className="text-text-tertiary shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                </span>
                <span className={cn(SEVERITY_COLORS[entry.severity] ?? "text-text-tertiary")}>
                  {entry.text}
                </span>
              </div>
            ))}
      </div>
    </Card>
  );
}
