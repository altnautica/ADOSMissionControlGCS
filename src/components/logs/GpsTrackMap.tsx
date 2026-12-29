"use client";

/**
 * @module GpsTrackMap
 * @description Mini GPS track map: the selected drone's whole track as a
 * polyline, with its distance and greatest height. Uses react-leaflet (dynamic
 * import, same pattern as OverviewMap).
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useMemo, useEffect, useRef } from "react";
import { useSelectedTrail } from "@/hooks/use-trail";
import { Card } from "@/components/ui/card";
import { MapContainer, Polyline, CircleMarker, useMap } from "react-leaflet";
import dynamic from "next/dynamic";
import L from "leaflet";
import { CHART_ERROR, CHART_SUCCESS, SERIES_COLORS } from "@/lib/theme/chart-palette";

const TileLayerSwitcher = dynamic(
  () =>
    import("@/components/map/TileLayerSwitcher").then((m) => ({
      default: m.TileLayerSwitcher,
    })),
  { ssr: false }
);

const FALLBACK_CENTER: [number, number] = [0, 0];

/**
 * Fit the map to the trail as it grows, until the operator pans or zooms:
 * after that the view is theirs and new points no longer snap it back.
 */
function FitBounds({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  const userMoved = useRef(false);

  useEffect(() => {
    const container = map.getContainer();
    const mark = () => {
      userMoved.current = true;
    };
    container.addEventListener("pointerdown", mark);
    container.addEventListener("wheel", mark, { passive: true });
    return () => {
      container.removeEventListener("pointerdown", mark);
      container.removeEventListener("wheel", mark);
    };
  }, [map]);

  useEffect(() => {
    if (userMoved.current || positions.length === 0) return;
    if (positions.length === 1) map.setView(positions[0], 17, { animate: false });
    else map.fitBounds(L.latLngBounds(positions), { padding: [20, 20], maxZoom: 18, animate: false });
  }, [map, positions]);

  return null;
}

export function GpsTrackMap() {
  const t = useTranslations("fcLive");
  const { points, distanceM: totalDist, maxAltM: maxAlt } = useSelectedTrail();
  const positions = useMemo(() => points.map((p): [number, number] => [p.lat, p.lon]), [points]);

  const startPos = positions.length > 0 ? positions[0] : null;
  const endPos = positions.length > 1 ? positions[positions.length - 1] : null;
  const center = startPos ?? FALLBACK_CENTER;

  return (
    <Card
      title={t("track")}
      state={startPos ? "ready" : "empty"}
      emptyText={t("noTrack")}
      trailing={startPos && (
        <span className="text-2xs tabular-nums text-text-tertiary">
          {endPos
            ? t("trackSize", { distance: totalDist >= 1000 ? `${(totalDist / 1000).toFixed(2)} km` : `${totalDist.toFixed(0)} m`, height: maxAlt.toFixed(0) })
            : t("noMovement")}
        </span>
      )}
    >
      <div className="min-h-0 flex-1 overflow-hidden rounded-md">
          <MapContainer
            center={center}
            zoom={15}
            className="w-full h-full bg-bg-tertiary"
            zoomControl={false}
          >
            <TileLayerSwitcher />
            <FitBounds positions={positions} />

            <Polyline
              positions={positions}
              pathOptions={{
                color: SERIES_COLORS[0],
                weight: 2,
                opacity: 0.8,
              }}
            />

            {/* Start marker — green */}
            {startPos && (
              <CircleMarker
                center={startPos}
                radius={4}
                pathOptions={{
                  color: CHART_SUCCESS,
                  fillColor: CHART_SUCCESS,
                  fillOpacity: 1,
                  weight: 1,
                }}
              />
            )}

            {/* End marker — red */}
            {endPos && (
              <CircleMarker
                center={endPos}
                radius={4}
                pathOptions={{
                  color: CHART_ERROR,
                  fillColor: CHART_ERROR,
                  fillOpacity: 1,
                  weight: 1,
                }}
              />
            )}
          </MapContainer>
      </div>
    </Card>
  );
}
