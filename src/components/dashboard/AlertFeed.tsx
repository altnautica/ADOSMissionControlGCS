"use client";

import { useTranslations } from "next-intl";
import { useFleetStore } from "@/stores/fleet-store";
import { AlertRow } from "@/components/shared/alert-row";
import { Card } from "@/components/ui/card";

export function AlertFeed() {
  const t = useTranslations("dashboard");
  const alerts = useFleetStore((s) => s.alerts);
  const acknowledgeAlert = useFleetStore((s) => s.acknowledgeAlert);

  const recent = alerts.slice(0, 10);

  return (
    <Card
      title={t("alertFeed.title")}
      state={recent.length === 0 ? "empty" : "ready"}
      emptyText={t("alertFeed.noAlerts")}
      padding={recent.length === 0}
      bodyClassName="pt-1 pb-1.5"
    >
      {recent.map((alert) => (
        <AlertRow key={alert.id} alert={alert} onAcknowledge={acknowledgeAlert} />
      ))}
    </Card>
  );
}
