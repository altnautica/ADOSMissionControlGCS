"use client";

/**
 * Desktop-only banner for the app's own updates.
 *
 * The main process checks for a newer release at startup but never downloads
 * one on its own. This banner is where the operator learns a version exists
 * and decides: download and install it where this build can, or open the
 * releases page where it cannot. A failed download or install is shown here
 * instead of disappearing into the main-process log, and a failed download can
 * be retried. A check that could not reach the release channel (normal for a
 * field GCS without internet) is shown as quiet information, not as a failure.
 *
 * Install restarts the app and drops every link, so it is disabled while any
 * vehicle is armed, or linked with an arm state it has not reported.
 *
 * Renders nothing in a browser build.
 *
 * @module components/layout/DesktopUpdateBanner
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Download, Info, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShellBanner } from "./ShellBanner";
import type { ElectronUpdateStatus } from "@/types/electron";
import { useNodeRegistryStore } from "@/stores/node-registry";

export function DesktopUpdateBanner(): React.ReactElement | null {
  const t = useTranslations("desktopUpdate");
  const [status, setStatus] = useState<ElectronUpdateStatus | null>(null);
  const [dismissed, setDismissed] = useState<ElectronUpdateStatus | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Any armed vehicle, or a linked one whose arm state is not known, blocks the
  // restart an install performs.
  const installBlocked = useNodeRegistryStore((s) =>
    Object.values(s.nodes).some(
      ({ fc }) =>
        fc.armState === "armed" ||
        (fc.managedId !== null && fc.status !== "offline" && fc.armState !== "disarmed"),
    ),
  );

  useEffect(() => {
    const updates = window.electronAPI?.updates;
    if (!updates) return;
    let live = true;
    const unsubscribe = updates.onStatus((next) => {
      setStatus(next);
      setActionError(null);
    });
    // The startup check can finish before this page mounts; a status pushed
    // after subscribing is newer than the one read back, so it wins.
    void updates.status().then((current) => {
      if (live) setStatus((prev) => prev ?? current);
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  const updates = typeof window === "undefined" ? undefined : window.electronAPI?.updates;
  if (!updates || !status || status.state === "idle" || status === dismissed) return null;

  const run = (action: () => Promise<void>) => {
    setActionError(null);
    action().catch((err: unknown) => {
      setActionError(err instanceof Error ? err.message : String(err));
    });
  };

  const dismissal = { onDismiss: () => setDismissed(status), dismissLabel: t("dismiss") };

  if (status.state === "check-failed") {
    return (
      <ShellBanner tone="neutral" icon={<Info size={14} />} {...dismissal}>
        {t("checkFailed", { message: status.message })}
      </ShellBanner>
    );
  }

  const failed = status.state === "error" ? status.message : actionError;
  if (failed) {
    const retryable = status.state === "error" && status.phase === "download";
    return (
      <ShellBanner
        tone="error"
        icon={<AlertTriangle size={14} />}
        actions={
          retryable && (
            <Button size="sm" variant="secondary" icon={<RotateCw size={12} />} onClick={() => run(updates.download)}>
              {t("retry")}
            </Button>
          )
        }
        {...dismissal}
      >
        {t("failed", { message: failed })}
      </ShellBanner>
    );
  }

  if (status.state === "available") {
    return (
      <ShellBanner
        tone="info"
        icon={<Download size={14} />}
        actions={
          status.installable ? (
            <Button size="sm" onClick={() => run(updates.download)}>
              {t("download")}
            </Button>
          ) : (
            <a
              href={status.releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-primary hover:underline focus-ring"
            >
              {t("openReleases")}
            </a>
          )
        }
        {...dismissal}
      >
        {t("available", { version: status.version })}
        {!status.installable && <> {t("manualOnly")}</>}
      </ShellBanner>
    );
  }

  if (status.state === "downloading") {
    return (
      <ShellBanner tone="info" icon={<Loader2 size={14} className="animate-spin" />}>
        {t("downloading", { version: status.version })}
      </ShellBanner>
    );
  }

  if (status.state !== "downloaded") return null;
  return (
    <ShellBanner
      tone="info"
      icon={<RotateCw size={14} />}
      actions={
        <Button
          size="sm"
          onClick={() => run(updates.install)}
          disabled={installBlocked}
          title={installBlocked ? t("installBlockedArmed") : undefined}
        >
          {t("install")}
        </Button>
      }
      {...dismissal}
    >
      {t("ready", { version: status.version })}
    </ShellBanner>
  );
}
