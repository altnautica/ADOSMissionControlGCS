"use client";

/**
 * @module AppShell
 * @description The connection layer and the visual shell, side by side. The
 * bridges own every vehicle link, so they are mounted outside everything that
 * draws: an error in the screen leaves the links, and the pilot streams on
 * them, up while the operator brings the screen back.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { SurfaceErrorBoundary } from "@/components/dashboard/node-detail/SurfaceErrorBoundary";
import { StorageFailureAlerts } from "@/components/history/StorageFailureAlerts";
import { PluginLifecycleUiHost } from "@/components/plugins/install-dialog/use-plugin-lifecycle-ui";
import { RetryingErrorBoundary } from "@/components/ui/RetryingErrorBoundary";
import { SilentErrorBoundary } from "@/components/ui/SilentErrorBoundary";
import { CommandShell } from "./CommandShell";
import { ShellBridges } from "./ShellBridges";

export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations("shell");
  return (
    <>
      <RetryingErrorBoundary label="ShellBridges">
        <ShellBridges />
      </RetryingErrorBoundary>
      <SilentErrorBoundary label="StorageFailureAlerts">
        <StorageFailureAlerts />
      </SilentErrorBoundary>
      <SilentErrorBoundary label="PluginLifecycleUiHost">
        <PluginLifecycleUiHost />
      </SilentErrorBoundary>
      <SurfaceErrorBoundary message={t("screenFailed")} retryLabel={t("screenRetry")}>
        <CommandShell>{children}</CommandShell>
      </SurfaceErrorBoundary>
    </>
  );
}
