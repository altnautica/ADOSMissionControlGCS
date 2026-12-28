"use client";

/**
 * @module PopoutShell
 * @description What surrounds a video window (`/popout/<deviceId>`): only the
 * readers its picture needs, the ground stations' fleet tables and the
 * detection boxes. It opens no vehicle links and draws no navigation, so a
 * window per drone never adds a second control station to the aircraft.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { FleetMembersBridge } from "@/components/command/FleetMembersBridge";
import { VisionDetectionsBridge } from "@/components/command/VisionDetectionsBridge";
import { SurfaceErrorBoundary } from "@/components/dashboard/node-detail/SurfaceErrorBoundary";
import { RetryingErrorBoundary } from "@/components/ui/RetryingErrorBoundary";
import { loadDemo } from "@/lib/demo/load";
import { useSettingsStore } from "@/stores/settings-store";

const DemoProvider = dynamic(
  () => loadDemo("provider").then((m) => m.DemoProvider),
  { ssr: false },
);

export function PopoutShell({ children }: { children: ReactNode }) {
  const t = useTranslations("shell");
  const demo = useSettingsStore((s) => s._hasHydrated && s.demoMode);
  return (
    <>
      <RetryingErrorBoundary label="FleetMembersBridge">
        <FleetMembersBridge />
      </RetryingErrorBoundary>
      <RetryingErrorBoundary label="PopoutFeeds">
        {demo ? <DemoProvider /> : <VisionDetectionsBridge />}
      </RetryingErrorBoundary>
      <SurfaceErrorBoundary message={t("screenFailed")} retryLabel={t("screenRetry")}>
        {children}
      </SurfaceErrorBoundary>
    </>
  );
}
