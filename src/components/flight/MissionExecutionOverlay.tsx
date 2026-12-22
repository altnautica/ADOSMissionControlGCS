"use client";

/**
 * @module MissionExecutionOverlay
 * @description The mission strip on the flight map: ETA to next waypoint and
 * cross-track error (XTE). Reads VFR_HUD (groundspeed) and
 * NAV_CONTROLLER_OUTPUT (wp distance, xtrack error) only while each is fresh,
 * and keys visibility on the heartbeat-backed flight mode, so a lost link
 * blanks the readings instead of freezing them.
 * Only visible when a mission is active.
 * @license GPL-3.0-only
 */

import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useMissionStore } from "@/stores/mission-store";
import { useLiveFlightMode } from "@/hooks/use-live-flight-mode";
import { useMissionStatus } from "@/lib/mission/use-mission-status";
import { useDroneManager } from "@/stores/drone-manager";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export function MissionExecutionOverlay() {
  const t = useTranslations("flightMap");
  const selectedId = useDroneManager((s) => s.selectedDroneId);
  // mission state: shown while the mission flies or is paused, never
  // inferred from flight-mode names.
  const mission = useMissionStatus(selectedId);
  const currentWaypoint = useMissionStore((s) => s.currentWaypoint);
  const waypointCount = useMissionStore((s) => s.waypoints.length);
  const nav = useFreshTelemetry("navController");
  const vfr = useFreshTelemetry("vfr");

  // The heartbeat gate the HUD applies: a mission state the link stopped
  // confirming is not shown as live.
  const linkLive = useLiveFlightMode() !== null;
  const showOverlay = linkLive && (mission?.state === "active" || mission?.state === "paused");

  const wpDist = nav?.wpDist ?? null;
  const xte = nav?.xtrackError ?? null;
  const groundspeed = vfr?.groundspeed;
  const eta =
    wpDist !== null && groundspeed !== undefined && groundspeed > 0.5 && wpDist > 0
      ? wpDist / groundspeed
      : null;

  if (!showOverlay) return null;

  const etaStr =
    eta === null
      ? NO_DATA_GLYPH
      : eta >= 60
        ? t("minutes", { min: Math.floor(eta / 60), s: Math.floor(eta % 60) })
        : t("seconds", { s: Math.floor(eta) });
  const xteStr = xte === null ? NO_DATA_GLYPH : `${Math.abs(xte).toFixed(1)} m`;
  const distStr =
    wpDist === null ? NO_DATA_GLYPH : wpDist >= 1000 ? `${(wpDist / 1000).toFixed(2)} km` : `${Math.round(wpDist)} m`;

  // Off the track by enough to matter takes a severity colour; on it, none.
  const xteColor =
    xte === null
      ? "text-text-tertiary"
      : Math.abs(xte) > 10
        ? "text-status-error"
        : Math.abs(xte) > 5
          ? "text-status-warning"
          : "text-text-primary";

  return (
    <dl
      data-testid="mission-strip"
      className="pointer-events-auto flex max-w-full items-center divide-x divide-border-default rounded-md border border-border-default bg-bg-secondary/90 py-1 text-2xs tabular-nums shadow-popover backdrop-blur-md"
    >
      {/* Waypoint progress: 1-based for the operator; no number when the FC's
          current item cannot be mapped onto this plan (no matching upload). */}
      <Reading label={t("waypoint")}>
        {currentWaypoint === null ? NO_DATA_GLYPH : currentWaypoint + 1}/{waypointCount}
      </Reading>
      <Reading label={t("distance")}>{distStr}</Reading>
      <Reading label={t("eta")}>{etaStr}</Reading>
      <Reading label={t("offTrack")} className={xteColor}>
        {xteStr}
      </Reading>
    </dl>
  );
}

function Reading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5 whitespace-nowrap px-2">
      <dt className="text-text-tertiary">{label}</dt>
      <dd className={cn("font-semibold", className ?? "text-text-primary")}>{children}</dd>
    </div>
  );
}
