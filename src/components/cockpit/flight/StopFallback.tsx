"use client";

/**
 * @module cockpit/flight/StopFallback
 * @description STOP on its own, in the top bar's corner, for when the bar (or
 * the whole flight screen) failed to render. It reads no store and no grid, so
 * whatever broke them cannot break it.
 * @license GPL-3.0-only
 */

import { OctagonX } from "lucide-react";

import { specString } from "@/lib/cockpit/spec-strings";
import { requestStop, STOP_HOLD_MS } from "./request-stop";

export function StopFallback({ droneId }: { droneId: string }) {
  const label = specString("stop.hold_label");
  return (
    <button
      type="button"
      data-testid="cockpit-kill"
      data-hold-ms={STOP_HOLD_MS}
      aria-label={label}
      title={label}
      onClick={() => void requestStop(droneId)}
      className="pointer-events-auto absolute right-2 top-2 z-40 flex h-12 min-w-24 items-center justify-center gap-1.5 rounded-md bg-status-error px-4 text-sm font-bold text-on-status focus-ring"
    >
      <OctagonX size={18} aria-hidden="true" />
      {specString("cockpit.stop")}
    </button>
  );
}
