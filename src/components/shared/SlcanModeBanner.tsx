"use client";

/**
 * Top-of-shell banner that reflects the SLCAN session state machine.
 *
 * Renders nothing in IDLE; otherwise a spinner while entering, leaving or
 * reconnecting, the FC's idle-revert window with a Resume button while SLCAN
 * is active, and the error with a dismiss button.
 *
 * The FC's CAN_SLCAN_TIMOUT reverts the port only after that many seconds
 * with no SLCAN traffic, so the banner states the idle window rather than
 * counting down to a deadline that a busy flash never reaches.
 *
 * @module components/shared/SlcanModeBanner
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Cable, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShellBanner } from "@/components/layout/ShellBanner";
import {
  useSlcanModeStore,
  type SlcanModeSnapshot,
} from "@/stores/slcan-mode-store";

const TRANSITION_KEYS = {
  ENTERING_SLCAN: "entering",
  EXITING_SLCAN: "exiting",
  RECONNECTING_MAVLINK: "reconnecting",
} as const;

function selectSnapshot(s: SlcanModeSnapshot): SlcanModeSnapshot {
  return s;
}

export function SlcanModeBanner(): React.ReactElement | null {
  const tk = useTranslations("shared.slcanModeBanner");
  const snapshot = useSlcanModeStore(selectSnapshot);
  const reset = useSlcanModeStore((s) => s.reset);
  const [resuming, setResuming] = useState(false);

  if (snapshot.state === "IDLE") return null;

  if (snapshot.state === "ERROR") {
    return (
      <ShellBanner
        tone="error"
        icon={<ShieldAlert size={14} />}
        testId="slcan-banner-error"
        onDismiss={reset}
        dismissLabel={tk("dismiss")}
      >
        {snapshot.errorMessage ?? tk("error")}
      </ShellBanner>
    );
  }

  if (snapshot.state === "SLCAN_ACTIVE") {
    const { timeoutSec, exitFn, bus } = snapshot;
    const handleResume = async () => {
      if (!exitFn || resuming) return;
      setResuming(true);
      try {
        await exitFn();
      } catch {
        // The arbiter pushes a markError into the store on failure; the
        // banner will flip to the ERROR variant on the next snapshot.
      } finally {
        setResuming(false);
      }
    };
    return (
      <ShellBanner
        tone="warning"
        icon={<Cable size={14} />}
        testId="slcan-banner-active"
        actions={
          exitFn ? (
            <Button
              size="sm"
              variant="secondary"
              data-testid="slcan-banner-resume"
              onClick={() => void handleResume()}
              loading={resuming}
            >
              {tk("resume")}
            </Button>
          ) : (
            <span className="text-2xs text-text-tertiary">{tk("resumeMAVLinkWhenTheFlash")}</span>
          )
        }
      >
        {timeoutSec != null && timeoutSec > 0
          ? tk("activeWithTimeout", { bus: String(bus), seconds: timeoutSec })
          : tk("active", { bus: String(bus) })}
      </ShellBanner>
    );
  }

  // ENTERING / EXITING / RECONNECTING share the spinner variant.
  return (
    <ShellBanner
      tone="info"
      icon={<Loader2 size={14} className="animate-spin" />}
      testId="slcan-banner-transition"
    >
      {tk(TRANSITION_KEYS[snapshot.state])}
    </ShellBanner>
  );
}
