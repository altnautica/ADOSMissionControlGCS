"use client";

/**
 * @module ShellBridges
 * @description The headless connection layer every route needs to receive
 * data: the flight-controller sessions, the agent state bridges, the
 * node-presence bridges that write the node registry, the fleet projector,
 * and the demo engine. All of it renders null, except the
 * dialog that asks for a reload after another window restored a backup.
 *
 * Mounted once by AppShell, outside the visual shell. A page opened in a fresh
 * tab starts with empty stores, so without these it would never see a vehicle.
 * Each bridge has a boundary of its own: one that throws takes down only what
 * it feeds, and is tried again.
 *
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { useSettingsStore } from "@/stores/settings-store";
import { loadDemo } from "@/lib/demo/load";
import { DemoResidueSweep } from "./DemoResidueSweep";
import { FcSessionBridge } from "./FcSessionBridge";
import { StatusTextLogBridge } from "./StatusTextLogBridge";
import { AudioSettingsBridge } from "@/components/config/AudioSettingsBridge";
import { AgentBridges } from "@/components/command/AgentBridges";
import { LocalDroneBridge } from "@/components/dashboard/LocalDroneBridge";
import { RelayedDroneBridge } from "@/components/dashboard/RelayedDroneBridge";
import { SwarmBeaconBridge } from "@/components/command/SwarmBeaconBridge";
import { VideoSessionBridge } from "@/components/command/VideoSessionBridge";
import { RetryingErrorBoundary } from "@/components/ui/RetryingErrorBoundary";
import { BackupRestoredNotice } from "./BackupRestoredNotice";
import { RestoredElsewhereDialog } from "./RestoredElsewhereDialog";

/**
 * Demo mode pulls in the whole `src/mock/` tree: the mock protocols, the iNav
 * mock and the parameter tables. `loadDemo` keeps it out of every production
 * chunk, and `next/dynamic` with `ssr: false` renders the provider only when
 * demo mode is on, so its chunk is fetched only then. The residue sweep that
 * must run when demo is OFF carries no mock imports.
 */
const DemoProvider = dynamic(
  () => loadDemo("provider").then((m) => m.DemoProvider),
  { ssr: false },
);

export function ShellBridges() {
  const demoMode = useSettingsStore((s) => s.demoMode);
  const settingsHydrated = useSettingsStore((s) => s._hasHydrated);
  return (
    <>
      <RetryingErrorBoundary label="DemoResidueSweep">
        <DemoResidueSweep />
      </RetryingErrorBoundary>
      <RetryingErrorBoundary label="DemoProvider">
        {settingsHydrated && demoMode ? <DemoProvider /> : null}
      </RetryingErrorBoundary>
      {/* Owns every vehicle link and persists across selection changes. */}
      <RetryingErrorBoundary label="FcSessionBridge">
        <FcSessionBridge />
      </RetryingErrorBoundary>
      <RetryingErrorBoundary label="AgentBridges">
        <AgentBridges />
      </RetryingErrorBoundary>
      {/* The drone clock offset behind the measured video latency, and the
          notices of a recording whose video session ended. */}
      <RetryingErrorBoundary label="VideoSessionBridge">
        <VideoSessionBridge />
      </RetryingErrorBoundary>
      {/* Every drone's STATUSTEXT, kept whether or not the Logs rail is open. */}
      <RetryingErrorBoundary label="StatusTextLogBridge">
        <StatusTextLogBridge />
      </RetryingErrorBoundary>
      <RetryingErrorBoundary label="BackupNotices">
        <BackupRestoredNotice />
        <RestoredElsewhereDialog />
      </RetryingErrorBoundary>
      <RetryingErrorBoundary label="AudioSettingsBridge">
        <AudioSettingsBridge />
      </RetryingErrorBoundary>
      {/* The presence bridges WRITE the node registry (local presence,
          plus relayed presence for a WFB-linked drone reached
          through a directly-paired ground node); the fleet projection
          (`useFleetDrones`) reads the registry, so a node seen on any
          transport renders once and an FC-less node never shows fabricated
          telemetry. */}
      <RetryingErrorBoundary label="LocalDroneBridge">
        <LocalDroneBridge />
      </RetryingErrorBoundary>
      <RetryingErrorBoundary label="RelayedDroneBridge">
        <RelayedDroneBridge />
      </RetryingErrorBoundary>
      {/* Feeds the fleet-slot beacon table the Swarm tab renders. */}
      <RetryingErrorBoundary label="SwarmBeaconBridge">
        <SwarmBeaconBridge />
      </RetryingErrorBoundary>
    </>
  );
}
