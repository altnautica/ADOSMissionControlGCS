"use client";

/**
 * @module map/MapFollower
 * @description Keeps a Leaflet map centred on a moving position. Re-centres
 * only when the position has moved visibly and without animation: the caller
 * re-renders at telemetry rate with a fresh position array each time, and a
 * pan restarted at that rate never finishes and keeps the map in motion.
 * With `openZoom`, a map opened before the position was known zooms in once on
 * the first one.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";

const FOLLOW_THRESHOLD_PX = 2;

export function MapFollower({ position, follow, openZoom }: { position: [number, number] | null; follow: boolean; openZoom?: number }) {
  const map = useMap();
  const placed = useRef(false);

  useEffect(() => {
    if (!follow || !position) return;
    if (!placed.current) {
      placed.current = true;
      if (openZoom !== undefined && map.getZoom() < openZoom) {
        map.setView(position, openZoom, { animate: false });
        return;
      }
    }
    const moved = map
      .latLngToContainerPoint(position)
      .distanceTo(map.latLngToContainerPoint(map.getCenter()));
    if (moved < FOLLOW_THRESHOLD_PX) return;
    map.setView(position, map.getZoom(), { animate: false });
  }, [map, position, follow, openZoom]);

  return null;
}
