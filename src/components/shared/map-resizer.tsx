"use client";

/**
 * @module shared/map-resizer
 * @description Tells Leaflet to measure its container again when the pane
 * around it changes size, so a folded sidebar never leaves grey tiles.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useMap } from "react-leaflet";

export function MapResizer() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}
