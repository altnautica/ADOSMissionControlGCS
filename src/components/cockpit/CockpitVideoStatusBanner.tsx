"use client";

/**
 * The picture-frozen banner, first in the flight screen's banner column.
 *
 * Shown while the receive path is still installed and the last decoded frame
 * is still on screen but nothing is arriving: without it a frozen picture
 * reads as a live one. It reads the spec's `video.state.frozen` (the cause
 * stays on `data-video-degraded`) and counts up from the moment the feed
 * went bad; the text never flashes.
 *
 * The video store is scoped to the selected drone, so the banner only speaks
 * while this cockpit's drone is the selected one.
 *
 * @license GPL-3.0-only
 */

import { specString } from "@/lib/cockpit/spec-strings";
import { useVideoStore, type VideoDegradedReason } from "@/stores/video-store";
import { useDroneManager } from "@/stores/drone-manager";
import { useClockTick } from "@/lib/agent/freshness";
import { cn } from "@/lib/utils";
import { BANNER_ORDER } from "./flight/BannerColumn";
import { formatElapsed, msSince } from "./band/format";

/** Why this cockpit's picture is frozen, or null while it is live (or not
 * this drone's, or not streaming). */
function useVideoFrozen(droneId: string): VideoDegradedReason | null {
  const selected = useDroneManager((s) => s.selectedDroneId === droneId);
  const isStreaming = useVideoStore((s) => s.isStreaming);
  const reason = useVideoStore((s) => s.degradedReason);
  return selected && isStreaming ? reason : null;
}

export function CockpitVideoStatusBanner({ droneId }: { droneId: string }) {
  const text = specString("video.state.frozen");
  const reason = useVideoFrozen(droneId);
  const since = useVideoStore((s) => s.degradedSince);
  useClockTick();

  if (reason === null) return null;

  return (
    <div
      role="status"
      data-testid="cockpit-video-frozen"
      data-video-degraded={reason}
      className={cn(
        BANNER_ORDER.frozen,
        "flex min-h-7 w-full items-center justify-center gap-3 rounded-md px-3 text-xs font-semibold",
      )}
      style={{
        color: "var(--hud-ink)",
        background: "color-mix(in oklch, var(--hud-crit) 72%, transparent)",
      }}
    >
      <span>{text}</span>
      {since !== null && <span className="tabular-nums">{formatElapsed(msSince(since))}</span>}
    </div>
  );
}
