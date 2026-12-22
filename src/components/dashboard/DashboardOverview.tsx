"use client";

/**
 * @module dashboard/DashboardOverview
 * @description The fleet at a glance: where it is, how it stands, each
 * aircraft's readout and the latest alerts. The map takes the height the page
 * has left; everything below it keeps its own.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ActiveMissionsCard } from "@/components/dashboard/ActiveMissionsCard";
import { AlertFeed } from "@/components/dashboard/AlertFeed";
import { AlertsCountCard } from "@/components/dashboard/AlertsCountCard";
import { AvgBatteryCard } from "@/components/dashboard/AvgBatteryCard";
import { DashboardMap } from "@/components/dashboard/DashboardMap";
import { FleetStatusCard } from "@/components/dashboard/FleetStatusCard";
import { FleetTelemetryCard } from "@/components/dashboard/FleetTelemetryCard";
import { QuickActionsBar } from "@/components/dashboard/QuickActionsBar";
import { Page } from "@/components/ui/page";

export function DashboardOverview() {
  const t = useTranslations("dashboard");
  return (
    <div className="flex-1 overflow-auto">
      <Page variant="wide" title={t("overviewTitle")} actions={<QuickActionsBar />}>
        <div className="grid min-h-[360px] flex-1 shrink-0 gap-3 @min-[900px]:grid-cols-5">
          <div className="min-h-[320px] overflow-hidden rounded-lg border border-border-default bg-bg-secondary @min-[900px]:col-span-3">
            <DashboardMap />
          </div>
          <div className="grid auto-rows-fr gap-3 @min-[560px]:grid-cols-2 @min-[900px]:col-span-2">
            <FleetStatusCard />
            <ActiveMissionsCard />
            <AvgBatteryCard />
            <AlertsCountCard />
          </div>
        </div>
        <div className="grid shrink-0 gap-3 @min-[1200px]:grid-cols-2">
          <FleetTelemetryCard />
          <AlertFeed />
        </div>
      </Page>
    </div>
  );
}
