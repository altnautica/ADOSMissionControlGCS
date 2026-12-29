/**
 * @module NavStatePill
 * @description Compact pill showing the iNav navigation state and active action.
 * Renders only while an iNav drone reports that navigation is flying it.
 * @license GPL-3.0-only
 */
"use client";

import { useTelemetryStore } from "@/stores/telemetry-store";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { Tooltip } from "@/components/ui/tooltip";
import { useClockTick } from "@/lib/agent/freshness";
import { isFresh } from "@/lib/telemetry/freshness";
import {
  inavNavActionLabel,
  inavNavModeLabel,
  inavNavStateLabel,
} from "@/lib/protocol/msp/inav-nav-status";

// ── Component ────────────────────────────────────────────────

export function NavStatePill() {
  const protocol = useDroneManager(selectSelectedProtocol);
  const firmwareType = protocol?.getVehicleInfo()?.firmwareType;

  const navMode = useTelemetryStore((s) => s.navMode);
  const navState = useTelemetryStore((s) => s.navState);
  const navAction = useTelemetryStore((s) => s.navAction);
  const updatedAt = useTelemetryStore((s) => s.navStatusUpdated);
  // Re-render as time passes so a nav status that stops arriving hides.
  useClockTick();

  if (firmwareType !== "inav" || navState === null) return null;
  // A stale MSP_NAV_STATUS says nothing about what navigation is doing now.
  if (!isFresh(updatedAt, Date.now())) return null;

  // Navigation is off: a chip that only says "NONE" tells the operator nothing.
  if (navState === 0 && !navMode) return null;
  const showAction = navAction !== null && navAction > 0;

  const modeLabel = navMode !== null ? inavNavModeLabel(navMode) : null;
  const stateLabel = inavNavStateLabel(navState);
  const actionLabel = navAction !== null ? inavNavActionLabel(navAction) : "";

  const parts = [
    modeLabel !== null ? `Nav mode: ${modeLabel}` : null,
    `Nav state: ${stateLabel}`,
    showAction ? `Nav action: ${actionLabel}` : null,
  ].filter((p): p is string => p !== null);
  const tooltipText = parts.join(", ");

  return (
    <Tooltip content={tooltipText}>
      <div
        role="status"
        aria-label={`iNav navigation state: ${tooltipText}`}
        className="flex items-center gap-1 border border-accent-primary/30 bg-accent-primary/10 px-2 py-0.5 font-mono text-2xs text-accent-primary"
      >
        <span>{navState === 0 ? modeLabel : stateLabel}</span>
        {showAction && (
          <>
            <span className="text-text-tertiary">/</span>
            <span>{actionLabel}</span>
          </>
        )}
      </div>
    </Tooltip>
  );
}
