"use client";

import { AlertTriangle, AlertCircle, Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/utils";
import type { Alert } from "@/lib/types";

interface AlertRowProps {
  alert: Alert;
  onAcknowledge?: (id: string) => void;
}

const severityIcons = {
  critical: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

const severityColors = {
  critical: "text-status-error",
  warning: "text-status-warning",
  info: "text-accent-primary",
};

export function AlertRow({ alert, onAcknowledge }: AlertRowProps) {
  const t = useTranslations("dashboard.alertFeed");
  const Icon = severityIcons[alert.severity];

  return (
    <div
      className={cn(
        "flex items-center gap-2 min-h-8 px-3 py-1 text-xs",
        alert.acknowledged && "opacity-50"
      )}
    >
      <Icon size={14} className={severityColors[alert.severity]} />
      <span className="text-text-tertiary font-mono tabular-nums shrink-0">
        {formatTime(alert.timestamp)}
      </span>
      <span className="font-medium text-text-primary shrink-0">{alert.droneName}</span>
      <span className="text-text-secondary flex-1 truncate">{alert.message}</span>
      {!alert.acknowledged && onAcknowledge && (
        <Button size="sm" variant="ghost" onClick={() => onAcknowledge(alert.id)}>
          {t("acknowledge")}
        </Button>
      )}
    </div>
  );
}
