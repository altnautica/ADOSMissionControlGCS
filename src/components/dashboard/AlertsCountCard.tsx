"use client";

import { useTranslations } from "next-intl";
import { useFleetStore } from "@/stores/fleet-store";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { AlertTriangle, AlertCircle } from "lucide-react";
import { CardHeadline } from "./CardHeadline";

export function AlertsCountCard() {
  const t = useTranslations("dashboard");
  const alerts = useFleetStore((s) => s.alerts);

  const unacked = alerts.filter((a) => !a.acknowledged);
  const critical = unacked.filter((a) => a.severity === "critical").length;
  const warning = unacked.filter((a) => a.severity === "warning").length;

  return (
    <Card
      title={t("alerts.title")}
      trailing={<CardHeadline value={unacked.length} label={t("alerts.unacknowledged")} />}
    >
      <StatRow
        icon={AlertCircle}
        label={t("alerts.levels.critical")}
        value={critical}
        tone={critical > 0 ? "error" : "default"}
      />
      <StatRow
        icon={AlertTriangle}
        label={t("alerts.levels.warning")}
        value={warning}
        tone={warning > 0 ? "warning" : "default"}
      />
    </Card>
  );
}
