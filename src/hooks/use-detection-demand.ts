"use client";

/**
 * @module use-detection-demand
 * @description Ask a drone's vision engine to run detection on one camera
 * while a view that draws detection overlays for it is mounted, enabled and
 * the page is visible. The lease is shared with every other view on the same
 * (drone, camera) and released when the last one closes or the page is
 * hidden; see {@link holdDetectionDemand}. Demo mode holds nothing.
 *
 * Returns where the lease stands, or null while no lease is held.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState, useSyncExternalStore } from "react";

import {
  holdDetectionDemand,
  type DetectionDemandStatus,
  type VisionDemandKind,
} from "@/lib/agent/detection-demand";
import { useWatchDetections } from "@/hooks/use-watch-detections";
import { isDemoMode } from "@/lib/utils";

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

export function useDetectionDemand(
  droneId: string | null,
  cameraId: string | null,
  enabled: boolean,
  kind: VisionDemandKind = "detection",
): DetectionDemandStatus | null {
  const visible = useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState !== "hidden",
    () => false,
  );
  const showing = enabled && visible && !!droneId && !!cameraId;
  const holding = showing && !isDemoMode();
  const [status, setStatus] = useState<DetectionDemandStatus | null>(null);
  // Counted in demo mode too: the simulated fleet feeds only watched drones.
  useWatchDetections(showing && kind === "detection" ? droneId : null);

  useEffect(() => {
    if (!holding || !droneId || !cameraId) return;
    // Reports the lease's current status at once, then every change.
    return holdDetectionDemand(droneId, cameraId, setStatus, kind);
  }, [holding, droneId, cameraId, kind]);

  return holding ? status : null;
}
