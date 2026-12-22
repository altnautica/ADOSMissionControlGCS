/**
 * @module GuidedTargetOverlay
 * @description The card on the flight map for the selected drone's active guided target:
 * a Fly Here in progress, or a Land Here repositioning before it descends.
 * Cancel commands the vehicle to hold (through the skill dispatcher, so a
 * refusal is reported) and ends the target; arrival and mode changes are
 * handled by the target's supervisor.
 * @license GPL-3.0-only
 */
"use client";

import { useGuidedStore } from "@/stores/guided-store";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { useDroneManager } from "@/stores/drone-manager";
import { activate, buildSkillContext } from "@/lib/skills";
import { cancelGuidedTarget } from "@/lib/skills/guided-target";
import { X, Navigation } from "lucide-react";
import { useTranslations } from "next-intl";
import { haversineDistance } from "@/lib/geo/distance";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { fmtDistance } from "@/lib/hud/format";

export function GuidedTargetOverlay() {
  const t = useTranslations("flightMap");
  const target = useGuidedStore((s) => s.target);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  // Only while fresh: a distance frozen at link loss must not read as live.
  const position = useFreshTelemetry("position");

  if (!target || target.droneId !== selectedDroneId) return null;

  // The cancel control stays reachable even with no position fix.
  const distance = position
    ? haversineDistance(position.lat, position.lon, target.lat, target.lon)
    : null;
  const purpose = target.purpose === "land" ? "land" : target.purpose === "loiter" ? "loiter" : "fly";
  const cancelLabel = t(`guided.${purpose}Cancel`);

  const cancel = () => {
    const { droneId } = target;
    cancelGuidedTarget();
    // Clearing the overlay alone left the vehicle flying on to the target.
    // Pause holds it where it is (LOITER on ArduPilot, Hold on PX4).
    void activate("pause", buildSkillContext(droneId));
  };

  return (
    <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-border-default bg-bg-secondary/90 py-1.5 pl-3 shadow-popover backdrop-blur-md">
      <Navigation size={13} className="shrink-0 text-accent-primary" aria-hidden="true" />
      <div className="flex flex-col text-2xs">
        <span className="font-semibold text-text-primary">{t(`guided.${purpose}`)}</span>
        <span className="tabular-nums text-text-secondary">
          {t("guided.remaining", { distance: distance === null ? NO_DATA_GLYPH : fmtDistance(distance) })}
        </span>
      </div>
      <button
        type="button"
        onClick={cancel}
        className="grid h-10 w-10 place-items-center rounded-md text-text-tertiary transition-colors hover:text-status-error"
        title={cancelLabel}
        aria-label={cancelLabel}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
