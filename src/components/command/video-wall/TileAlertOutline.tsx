"use client";

/**
 * @module video-wall/TileAlertOutline
 * @description Outlines a tile for a moment when its drone sees something new
 * or its link fails. It only draws: it never moves the wall, the keyboard focus
 * or the enlarged tile. With reduced motion the outline appears and goes
 * without a fade (the app-wide rule in `styles/base.css`).
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useVisionDetectionsStore } from "@/stores/vision-detections-store";
import { createDetectionWatch } from "./tile-alerts";

export const ALERT_MS = 1_600;

type AlertKind = "detection" | "fault";

/** `nodeId` keys the drone's detections; `fault` is whether its link or video
 * is down now. */
export function TileAlertOutline({ nodeId, fault }: { nodeId: string; fault: boolean }) {
  // The kind outlives `on`, so the outline keeps its colour while it fades.
  const [alert, setAlert] = useState<{ kind: AlertKind; on: boolean }>({ kind: "detection", on: false });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wasFault = useRef(fault);
  const flash = useRef((kind: AlertKind) => {
    clearTimeout(timer.current);
    setAlert({ kind, on: true });
    timer.current = setTimeout(() => setAlert({ kind, on: false }), ALERT_MS);
  });

  useEffect(() => {
    if (fault && !wasFault.current) flash.current("fault");
    wasFault.current = fault;
  }, [fault]);

  useEffect(() => {
    const isNew = createDetectionWatch();
    return useVisionDetectionsStore.subscribe((s, prev) => {
      const batch = s.batches[nodeId];
      if (batch && batch !== prev.batches[nodeId] && isNew(batch, Date.now())) flash.current("detection");
    });
  }, [nodeId]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div
      aria-hidden
      data-testid="tile-alert"
      data-alert={alert.on ? alert.kind : undefined}
      className={cn(
        "pointer-events-none absolute inset-0 z-30 rounded-md border-2 transition-opacity duration-popover ease-out",
        alert.kind === "fault" ? "border-status-error" : "border-status-warning",
        alert.on ? "opacity-100" : "opacity-0",
      )}
    />
  );
}
