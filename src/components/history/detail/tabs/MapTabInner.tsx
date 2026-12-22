"use client";

/**
 * Inner Leaflet map for the History detail Map tab.
 *
 * Pulled into a separate file because react-leaflet uses `window` and must be
 * dynamic-imported with `ssr: false`. Renders a single-color polyline plus
 * takeoff and landing markers.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { MapContainer, Polyline, Marker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FlightRecord } from "@/lib/types";
import { BasemapLayer } from "@/components/map/BasemapLayer";
import { FitToBounds } from "@/components/map/FitToBounds";
import { CHART_ERROR, CHART_SUCCESS, CHART_SURFACE, SERIES_COLORS } from "@/lib/theme/chart-palette";

function endpointIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<div style="background:${color};width:14px;height:14px;border-radius:50%;border:2px solid ${CHART_SURFACE};box-shadow:0 0 0 1px ${color}"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

const TAKEOFF_ICON = endpointIcon(CHART_SUCCESS);
const LANDING_ICON = endpointIcon(CHART_ERROR);

interface MapTabInnerProps {
  record: FlightRecord;
}

export default function MapTabInner({ record }: MapTabInnerProps) {
  const path = useMemo<[number, number][]>(() => record.path ?? [], [record.path]);
  const hasPath = path.length >= 2;

  const bounds = useMemo<L.LatLngBoundsExpression | null>(() => {
    if (hasPath) return path;
    if (record.takeoffLat !== undefined && record.takeoffLon !== undefined) {
      return [[record.takeoffLat, record.takeoffLon]];
    }
    return null;
  }, [hasPath, path, record.takeoffLat, record.takeoffLon]);

  const initialCenter: [number, number] = hasPath
    ? path[0]
    : [record.takeoffLat ?? 0, record.takeoffLon ?? 0];

  return (
    <div className="h-full min-h-80 w-full overflow-hidden rounded-lg">
      <MapContainer
        center={initialCenter}
        zoom={15}
        scrollWheelZoom
        className="h-full w-full bg-bg-tertiary"
      >
        <BasemapLayer />
        {hasPath && (
          <Polyline
            positions={path as [number, number][]}
            pathOptions={{ color: SERIES_COLORS[0], weight: 3, opacity: 0.9 }}
          />
        )}
        {record.takeoffLat !== undefined && record.takeoffLon !== undefined && (
          <Marker
            position={[record.takeoffLat, record.takeoffLon]}
            icon={TAKEOFF_ICON}
          />
        )}
        {record.landingLat !== undefined && record.landingLon !== undefined && (
          <Marker
            position={[record.landingLat, record.landingLon]}
            icon={LANDING_ICON}
          />
        )}
        <FitToBounds bounds={bounds} />
      </MapContainer>
    </div>
  );
}
