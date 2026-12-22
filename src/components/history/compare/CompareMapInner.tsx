"use client";

/**
 * Leaflet map of the compared flights, one colour per flight: a round marker
 * at takeoff, a square one at landing. Dynamic-imported with `ssr: false`.
 *
 * @license GPL-3.0-only
 */

import { Fragment, useMemo } from "react";
import { MapContainer, Polyline, Marker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FlightRecord } from "@/lib/types";
import { BasemapLayer } from "@/components/map/BasemapLayer";
import { FitToBounds } from "@/components/map/FitToBounds";
import { CHART_SURFACE, SERIES_COLORS } from "@/lib/theme/chart-palette";

function makeIcon(color: string, round: boolean): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<div style="background:${color};width:12px;height:12px;${round ? "border-radius:50%;" : ""}border:2px solid ${CHART_SURFACE}"></div>`,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
}

export default function CompareMapInner({ records }: { records: FlightRecord[] }) {
  const bounds = useMemo<L.LatLngBoundsExpression | null>(() => {
    const all = records.flatMap((r) => r.path ?? []);
    return all.length >= 2 ? all : null;
  }, [records]);

  const first = records.find((r) => r.path?.length)?.path?.[0];
  const center: [number, number] = first ?? [records[0]?.takeoffLat ?? 0, records[0]?.takeoffLon ?? 0];

  return (
    <MapContainer center={center} zoom={15} scrollWheelZoom className="h-full w-full bg-bg-tertiary">
      <BasemapLayer />
      {records.map((r, i) => {
        const color = SERIES_COLORS[i % SERIES_COLORS.length];
        return (
          <Fragment key={r.id}>
            {r.path && r.path.length >= 2 && (
              <Polyline positions={r.path} pathOptions={{ color, weight: 3, opacity: 0.9 }} />
            )}
            {r.takeoffLat !== undefined && r.takeoffLon !== undefined && (
              <Marker position={[r.takeoffLat, r.takeoffLon]} icon={makeIcon(color, true)} />
            )}
            {r.landingLat !== undefined && r.landingLon !== undefined && (
              <Marker position={[r.landingLat, r.landingLon]} icon={makeIcon(color, false)} />
            )}
          </Fragment>
        );
      })}
      <FitToBounds bounds={bounds} />
    </MapContainer>
  );
}
