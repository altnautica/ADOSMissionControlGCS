"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Settings, Zap, X, Star, BookOpen } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { withLocale } from "./LocaleGroup";
import { CommandNav } from "./CommandNav";
import { ShellCompactMenu } from "./ShellCompactMenu";
import { OPEN_COMMAND_PALETTE_EVENT, openCommandPalette, usePaletteChordLabel } from "@/lib/command-palette-open";
import { RightRail } from "./RightRail";
import { FailsafeAlertBanner } from "@/components/flight/FailsafeAlertBanner";
import { SlcanModeBanner } from "@/components/shared/SlcanModeBanner";
import { DesktopUpdateBanner } from "./DesktopUpdateBanner";
import { useSettingsStore } from "@/stores/settings-store";
import { LocalStorageBanner } from "./LocalStorageBanner";
import { LocalStationOffer } from "./LocalStationOffer";
import { SettingsReadBanner } from "./SettingsReadBanner";
import { AlertsButton } from "./AlertsButton";
import { ShellBannerStack } from "./ShellBanner";
import { WhatsNewButton } from "@/components/whats-new/WhatsNewButton";
import { useUiStore } from "@/stores/ui-store";
import { useGcsLocation } from "@/hooks/use-gcs-location";
import { usePlatform } from "@/hooks/use-platform";
import { useDisconnectGuard } from "@/hooks/use-disconnect-guard";
import { DisconnectGuard } from "@/components/fc/shared/DisconnectGuard";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ArmedWriteConfirmDialog } from "@/components/indicators/ArmedWriteConfirmDialog";
import { PilotLeaveDialog } from "@/components/indicators/PilotLeaveDialog";
import { UnsavedChangesDialog } from "@/components/fc/shared/UnsavedChangesDialog";
import { guardLeave } from "@/stores/dirty-panels-store";
import { RetryingErrorBoundary } from "@/components/ui/RetryingErrorBoundary";
import { SilentErrorBoundary } from "@/components/ui/SilentErrorBoundary";
import { cn } from "@/lib/utils";
import Link from "next/link";

import { MeshToastBridge } from "@/components/command/MeshToastBridge";
import { Px4EventsBridge } from "@/components/command/Px4EventsBridge";
import { RoleBadge } from "@/components/command/RoleBadge";
// Cockpit skill platform — register the built-in skills once and keep the
// selected drone's skill state fresh, shell-wide, so the Skill Bar + the
// keyboard/gamepad dispatcher have a live registry wherever the operator flies.
import { registerBuiltins, initSkillSubscriptions } from "@/lib/skills";
import { SkillConfirmHost } from "@/components/cockpit/SkillConfirmHost";
import { ChecklistAutoRunner } from "@/components/flight/ChecklistAutoRunner";
import { useSkillInput } from "@/hooks/use-skill-input";
import { useSkillToastBridge } from "@/hooks/use-skill-toast-bridge";
// Single operator-confirm host for safety-critical plugin RPCs
// (command.send / mission.write). Mounted shell-wide so any plugin iframe can
// raise a confirm; when absent, requestPluginConfirm denies (safe default).
import { PluginConfirmHost } from "@/components/plugins/PluginConfirmHost";
// Wires the live toast callback into the plugin notifier seam so a plugin's
// notification.channel (ctx.notifications.publish) reaches the operator.
import { PluginNotifierHost } from "@/components/plugins/PluginNotifierHost";
// Headless host for the fleet notification.channel slot: a GCS-level plugin's
// background notification iframe runs shell-wide and publishes toasts.
import { FleetNotificationChannelHost } from "@/components/plugins/FleetNotificationChannelHost";
// Headless local-first MCP activity feed: tails the local MCP server's file and
// drives the right-rail MCP panel + the auto-navigate bridge, shell-wide.
import { McpActivityFeed } from "@/components/mcp/watch/McpActivityFeed";
import { McpAutoNavBridge } from "@/components/mcp/watch/McpAutoNavBridge";
import { DISCLAIMER_VERSION } from "@/components/onboarding/constants";
import { useConnectDialogStore } from "@/stores/connect-dialog-store";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { useRegionOfferStore } from "@/stores/region-offer-store";
import { useShellModalsAllowed } from "@/hooks/use-shell-modals-allowed";
import { useFlightScreenStore } from "@/stores/flight-screen-store";
import { useSkillInputStore } from "@/stores/skill-input-store";

// Rarely-open modals load as separate chunks so they stay out of every
// route's first load (same pattern as CockpitView's sheets).
const CommandPalette = dynamic(
  withLocale(["fc", "settings", "agent"], () => import("@/components/shared/command-palette").then((m) => m.CommandPalette)),
  { ssr: false },
);
const ConnectDialog = dynamic(
  withLocale(["agent"], () => import("@/components/connect/ConnectDialog").then((m) => m.ConnectDialog)),
  { ssr: false },
);
const PairedRegionOffer = dynamic(
  withLocale(["agent"], () => import("@/components/command/PairedRegionOffer").then((m) => m.PairedRegionOffer)),
  { ssr: false },
);
const WelcomeModal = dynamic(
  withLocale(["agent"], () => import("@/components/onboarding/WelcomeModal").then((m) => m.WelcomeModal)),
  { ssr: false },
);
const DisclaimerGate = dynamic(
  () => import("@/components/onboarding/DisclaimerGate").then((m) => m.DisclaimerGate),
  { ssr: false },
);

export function CommandShell({ children }: { children: React.ReactNode }) {
  useGcsLocation();

  // Register the built-in skills + start the registry subscriptions, and stop
  // them on unmount. Both are idempotent (guard flags) so React strict-mode's
  // double invoke and any remount are safe.
  useEffect(() => {
    registerBuiltins();
    return initSkillSubscriptions();
  }, []);

  // The one keyboard + gamepad skill dispatcher. Live only while a flying
  // surface (Cockpit, Flight actions) is mounted and nothing owns input.
  useSkillInput();
  // The one route from the dispatcher's feedback (refusals, no link, the FC's
  // own answer) to the toast host, for every surface that fires skills.
  useSkillToastBridge();

  const t = useTranslations("shell");
  const paletteChord = usePaletteChordLabel();
  const { isElectron, isWindows, isLinux } = usePlatform();
  const {
    guardDroneId,
    commitAndDisconnect,
    discardAndDisconnect,
    cancelDisconnect,
    requestDisconnect,
    armedDrone,
    confirmArmedDisconnect,
    cancelArmedDisconnect,
  } = useDisconnectGuard();
  const tGuard = useTranslations("panelCommit.disconnectGuard");

  // Listen for disconnect requests from other components (e.g. ActiveConnections)
  useEffect(() => {
    const handler = (e: Event) => {
      const droneId = (e as CustomEvent<string>).detail;
      if (droneId) requestDisconnect(droneId);
    };
    window.addEventListener("request-disconnect", handler);
    return () => window.removeEventListener("request-disconnect", handler);
  }, [requestDisconnect]);
  const demo = useSettingsStore((s) => s.demoMode);
  const setDemoMode = useSettingsStore((s) => s.setDemoMode);

  const immersiveMode = useUiStore((s) => s.immersiveMode);
  const exitImmersiveMode = useUiStore((s) => s.exitImmersiveMode);
  const hasHydrated = useSettingsStore((s) => s._hasHydrated);
  const onboarded = useSettingsStore((s) => s.onboarded);
  const readFailed = useSettingsStore((s) => s._readFailed);
  // Shell modals wait while a cockpit is on screen or a vehicle is armed.
  const shellModalsAllowed = useShellModalsAllowed();
  // The flight screen has its own palette; Ctrl+K opens only that one there.
  const flightScreenOpen = useFlightScreenStore((s) => s.mounted > 0);
  // The app palette is unmounted there, so the top bar's button opens the
  // flight screen's own.
  useEffect(() => {
    if (!flightScreenOpen) return;
    const openCockpitPalette = () => useSkillInputStore.getState().setPaletteOpen(true);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, openCockpitPalette);
    return () => window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, openCockpitPalette);
  }, [flightScreenOpen]);
  const disclaimerCurrent = useSettingsStore(
    (s) => s.disclaimerAccepted && s.disclaimerVersion >= DISCLAIMER_VERSION,
  );
  const connectOpen = useConnectDialogStore((s) => s.open);
  const pairOpen = usePairDialogStore((s) => s.open);
  const justPaired = useRegionOfferStore((s) => s.node !== null);
  // The connect dialog stays mounted once opened: it owns a post-pair
  // selection timer that must outlive the close.
  const [connectMounted, setConnectMounted] = useState(false);
  if ((connectOpen || pairOpen) && !connectMounted) setConnectMounted(true);

  // Route changes requested by non-component code (the MCP activity row "jump"
  // + the auto-navigate follow bridge) ride a CustomEvent, pushed here where
  // useRouter exists.
  const router = useRouter();
  useEffect(() => {
    const handler = (e: Event) => {
      const path = (e as CustomEvent<string>).detail;
      if (typeof path === "string" && path) guardLeave(() => router.push(path));
    };
    window.addEventListener("ados:navigate", handler);
    return () => window.removeEventListener("ados:navigate", handler);
  }, [router]);

  // Escape leaves immersive mode, unless a dialog or a list took the key.
  useEffect(() => {
    if (!immersiveMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) exitImmersiveMode();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [immersiveMode, exitImmersiveMode]);

  return (
    <div className="flex flex-col h-dvh">
      {/* Welcome onboarding modal */}
      {shellModalsAllowed && hasHydrated && !onboarded && !readFailed && (
        <SilentErrorBoundary label="WelcomeModal">
          <WelcomeModal />
        </SilentErrorBoundary>
      )}

      {/* Disclaimer gate for an operator past onboarding who has not accepted
          the current one, or whose settings could not say whether they did. */}
      {shellModalsAllowed && hasHydrated && (onboarded || readFailed) && !disclaimerCurrent && <DisclaimerGate />}

      {/* Armed-state parameter write confirmation dialog */}
      <ArmedWriteConfirmDialog />

      {/* Leaving a drone that acts on losing this station asks first */}
      <PilotLeaveDialog />

      {/* Save, Discard or Stay before leaving a page with unsaved edits */}
      <UnsavedChangesDialog />

      {/* Top bar */}
      {!immersiveMode && <header className={cn(
        "h-12 flex items-center justify-between px-4 bg-bg-secondary border-b border-border-default shrink-0",
        isElectron && isWindows && "pr-[140px]",
        isElectron && !isLinux && "[-webkit-app-region:drag]"
      )}>
        {/* Left — Wordmark */}
        <div className={cn("flex items-baseline gap-1.5", isElectron && !isLinux && "[-webkit-app-region:no-drag]")}>
          <span className="font-display text-sm font-semibold text-accent-primary">
            ADOS
          </span>
          <span className="text-2xs text-text-tertiary font-medium">
            {t("missionControl")}
          </span>
          {demo && (
            <Tooltip content={t("exitDemo")} position="bottom">
              <button
                onClick={() => setDemoMode(false)}
                className="flex items-center gap-1 px-1.5 py-0.5 text-2xs font-semibold bg-status-warning/20 text-status-warning hover:bg-status-warning/30 transition-colors"
              >
                {t("demo")}
                <X size={10} />
              </button>
            </Tooltip>
          )}
        </div>

        {/* Center — Navigation */}
        <div className={cn("self-stretch hidden md:flex", isElectron && !isLinux && "[-webkit-app-region:no-drag]")}>
          <CommandNav />
        </div>

        {/* Right — Status indicators */}
        <div className={cn("flex items-center gap-3", isElectron && !isLinux && "[-webkit-app-region:no-drag]")}>
          {/* Ground-station role badge */}
          <SilentErrorBoundary label="RoleBadge">
            <RoleBadge />
          </SilentErrorBoundary>

          <SilentErrorBoundary label="AlertsButton">
            <AlertsButton />
          </SilentErrorBoundary>

          {/* Below md the nav and header links fold into one menu button. */}
          <div className="md:hidden flex items-center">
            <ShellCompactMenu />
          </div>

          <div className="hidden md:flex items-center gap-3">
          {/* Command palette chord; a click opens the palette too */}
          <Tooltip content={t("commandPalette")} position="bottom">
            <button
              type="button"
              onClick={openCommandPalette}
              aria-label={t("commandPalette")}
              className="text-2xs text-text-tertiary hover:text-text-secondary border border-border-default px-1 py-0.5 font-mono"
            >
              {paletteChord}
            </button>
          </Tooltip>

          {/* Read-only release notes */}
          <SilentErrorBoundary label="WhatsNewButton">
            <WhatsNewButton />
          </SilentErrorBoundary>

          {/* Discord */}
          <Tooltip content={t("joinDiscord")} position="bottom">
            <a
              href="https://discord.gg/uxbvuD4d5q"
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-secondary hover:text-text-primary transition-colors"
              aria-label={t("joinDiscord")}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>
            </a>
          </Tooltip>

          {/* Docs */}
          <Tooltip content={t("docs")} position="bottom">
            <a
              href="https://docs.altnautica.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-secondary hover:text-text-primary transition-colors"
              aria-label={t("docs")}
            >
              <BookOpen size={16} />
            </a>
          </Tooltip>

          {/* GitHub Star */}
          <Tooltip content={t("starOnGitHub")} position="bottom">
            <a
              href="https://github.com/altnautica/ADOSMissionControlGCS"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-text-secondary hover:text-text-primary transition-colors"
              aria-label={t("starOnGitHub")}
            >
              <Star size={16} />
              <span className="text-xs hidden sm:inline">{t("star")}</span>
            </a>
          </Tooltip>

          {/* Flash Tool */}
          <Tooltip content={t("flashTool")} position="bottom">
            <Link
              href="/config/firmware"
              className="text-text-secondary hover:text-text-primary transition-colors"
              aria-label={t("flashTool")}
            >
              <Zap size={16} />
            </Link>
          </Tooltip>

          {/* Settings */}
          <Tooltip content={t("settings")} position="bottom">
            <Link
              href="/config"
              className="text-text-secondary hover:text-text-primary transition-colors"
              aria-label={t("settings")}
            >
              <Settings size={16} />
            </Link>
          </Tooltip>
          </div>
        </div>
      </header>}

      {/* Connect dialog */}
      {connectMounted && (
        <SilentErrorBoundary label="ConnectDialog" resetKey={connectOpen || pairOpen}>
          <ConnectDialog />
        </SilentErrorBoundary>
      )}

      {/* A node just paired without a region is offered the operator's own */}
      {shellModalsAllowed && justPaired && (
        <SilentErrorBoundary label="PairedRegionOffer">
          <PairedRegionOffer />
        </SilentErrorBoundary>
      )}

      {/* Disconnect guard — warns about uncommitted param writes */}
      <DisconnectGuard
        droneId={guardDroneId}
        onCommitAndDisconnect={commitAndDisconnect}
        onDiscardAndDisconnect={discardAndDisconnect}
        onCancel={cancelDisconnect}
      />

      {/* Disconnecting a possibly armed drone asks first. */}
      <ConfirmDialog
        open={armedDrone !== null}
        onConfirm={confirmArmedDisconnect}
        onCancel={cancelArmedDisconnect}
        title={tGuard(armedDrone?.armState === "unknown" ? "armedUnknownTitle" : "armedTitle")}
        message={tGuard(armedDrone?.armState === "unknown" ? "armedUnknownMessage" : "armedMessage", {
          name: armedDrone?.name ?? "",
        })}
        confirmLabel={tGuard("armedConfirm")}
        variant="danger"
      />

      {/* Body — the primary content column plus a global right-hand rail
          (MCP activity watch + flight logs) that persists across routes. */}
      {/* Clipped, not hidden: a hidden box still scrolls when focus or a
          search moves to something past its edge, and nothing scrolls it back. */}
      <main className="relative flex-1 min-h-0 flex overflow-clip">
        {!flightScreenOpen && (
          <SilentErrorBoundary label="CommandPalette">
            <CommandPalette />
          </SilentErrorBoundary>
        )}
        <div className="relative flex-1 flex flex-col overflow-clip min-w-0">
          <ShellBannerStack>
            <RetryingErrorBoundary label="FailsafeAlertBanner">
              <FailsafeAlertBanner />
            </RetryingErrorBoundary>
            <SilentErrorBoundary label="SlcanModeBanner">
              <SlcanModeBanner />
            </SilentErrorBoundary>
            <SilentErrorBoundary label="DesktopUpdateBanner">
              {!immersiveMode && <DesktopUpdateBanner />}
            </SilentErrorBoundary>
            <SilentErrorBoundary label="SettingsReadBanner">
              <SettingsReadBanner />
            </SilentErrorBoundary>
            <SilentErrorBoundary label="LocalStorageBanner">
              {!immersiveMode && <LocalStorageBanner />}
            </SilentErrorBoundary>
            <SilentErrorBoundary label="LocalStationOffer">
              {!immersiveMode && <LocalStationOffer />}
            </SilentErrorBoundary>
          </ShellBannerStack>
          {children}
        </div>
        {!immersiveMode && (
          <SilentErrorBoundary label="RightRail">
            <RightRail />
          </SilentErrorBoundary>
        )}
        <SilentErrorBoundary label="MeshToastBridge">
          <MeshToastBridge />
        </SilentErrorBoundary>
        <SilentErrorBoundary label="Px4EventsBridge">
          <Px4EventsBridge />
        </SilentErrorBoundary>

        {/* Skill confirm host — always mounted so any dispatch path (the
            cockpit's Skill Bar, keyboard, or gamepad) can open a confirm dialog
            from anywhere. The Skill Bar itself lives in the Cockpit tab. STOP
            confirms here, so it comes back on its own after an error. */}
        <RetryingErrorBoundary label="SkillConfirmHost">
          <SkillConfirmHost />
        </RetryingErrorBoundary>
        {/* Keeps the selected drone's pre-flight checklist live from telemetry,
            so the readiness the confirm host reads never depends on the
            checklist view being open. */}
        <RetryingErrorBoundary label="ChecklistAutoRunner">
          <ChecklistAutoRunner />
        </RetryingErrorBoundary>

        {/* Operator-confirm host for safety-critical plugin RPCs. */}
        <SilentErrorBoundary label="PluginConfirmHost">
          <PluginConfirmHost />
        </SilentErrorBoundary>

        {/* Plugin notifier seam → toast wiring + the headless fleet
            notification.channel host (a GCS-level plugin's background
            notification iframe runs shell-wide). Both inert until a plugin
            uses them. */}
        <SilentErrorBoundary label="PluginNotifierHost">
          <PluginNotifierHost />
        </SilentErrorBoundary>
        <SilentErrorBoundary label="FleetNotificationChannelHost">
          <FleetNotificationChannelHost />
        </SilentErrorBoundary>

        {/* Local-first MCP activity: the feed tails the local file into the
            store; the bridge auto-navigates to the surface each tool touches
            (when Follow-Lock is on). Both inert until the MCP writes activity. */}
        <SilentErrorBoundary label="McpActivity">
          <McpActivityFeed />
          <McpAutoNavBridge />
        </SilentErrorBoundary>
      </main>
    </div>
  );
}
