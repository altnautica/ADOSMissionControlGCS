"use client";

/**
 * Fleet Coverage Map — heatmap + polyline overlay + polygon search.
 *
 * Dynamic-imported with `ssr: false` because react-leaflet uses `window`.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Polyline, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapControl } from "@/components/map/MapControl";
import { Button } from "@/components/ui/button";
import type { FlightRecord } from "@/lib/types";
import { DEFAULT_CENTER } from "@/lib/map-constants";
import { pointInPolygon } from "@/lib/geo/distance";
import { BasemapLayer } from "@/components/map/BasemapLayer";
import { FitToBounds } from "@/components/map/FitToBounds";
import {
  CHART_ERROR, CHART_SUCCESS, CHART_SURFACE, CHART_WARNING, SERIES_COLORS, resolveChartColor, withAlpha,
} from "@/lib/theme/chart-palette";

const AREA_COLOR = SERIES_COLORS[0];

// leaflet.heat adds heatLayer to the L namespace at import time and ships no
// type declarations of its own.
declare module "leaflet" {
  function heatLayer(
    latlngs: [number, number, number][],
    options?: { radius?: number; blur?: number; maxZoom?: number; gradient?: Record<number, string> },
  ): Layer;
}

// ── Heatmap layer (leaflet.heat) ─────────────────────────────

/** Hook that adds/removes a leaflet.heat layer on the map. */
function HeatLayer({ points, show }: { points: [number, number, number][]; show: boolean }) {
  const map = useMap();
  const layerRef = useRef<L.Layer | null>(null);

  useEffect(() => {
    if (!show || points.length === 0) {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
      return;
    }

    // leaflet.heat attaches L.heatLayer to the L namespace at import time.
    // Dynamic import avoids SSR issues. It can resolve after the layer was
    // switched off or the map closed; nothing is drawn then.
    let cancelled = false;
    void import("leaflet.heat").then(() => {
      if (cancelled) return;
      if (layerRef.current) map.removeLayer(layerRef.current);
      const heat = L.heatLayer(points, {
        radius: 18,
        blur: 20,
        maxZoom: 17,
        // The heat layer paints a canvas, which cannot read CSS variables.
        gradient: {
          0.2: resolveChartColor(withAlpha(SERIES_COLORS[0], 0.5)),
          0.4: resolveChartColor(SERIES_COLORS[0]),
          0.6: resolveChartColor(CHART_SUCCESS),
          0.8: resolveChartColor(CHART_WARNING),
          1.0: resolveChartColor(CHART_ERROR),
        },
      });
      heat.addTo(map);
      layerRef.current = heat;
    });

    return () => {
      cancelled = true;
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [map, points, show]);

  return null;
}

// ── Polygon search layer ─────────────────────────────────────

function PolygonDrawTool({
  onComplete,
  active,
}: {
  onComplete: (vertices: [number, number][]) => void;
  active: boolean;
}) {
  const map = useMap();
  const verticesRef = useRef<[number, number][]>([]);
  const markersRef = useRef<L.Marker[]>([]);
  const polylineRef = useRef<L.Polyline | null>(null);
  const polygonRef = useRef<L.Polygon | null>(null);
  // Read when the area closes: a new callback must not restart the drawing.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const cleanup = useCallback(() => {
    for (const m of markersRef.current) map.removeLayer(m);
    markersRef.current = [];
    if (polylineRef.current) {
      map.removeLayer(polylineRef.current);
      polylineRef.current = null;
    }
    if (polygonRef.current) {
      map.removeLayer(polygonRef.current);
      polygonRef.current = null;
    }
    verticesRef.current = [];
  }, [map]);

  useEffect(() => {
    if (!active) {
      cleanup();
      return;
    }

    const container = map.getContainer();
    container.style.cursor = "crosshair";

    const handleClick = (e: L.LeafletMouseEvent) => {
      const pt: [number, number] = [e.latlng.lat, e.latlng.lng];
      const verts = verticesRef.current;

      // Close polygon on clicking near first vertex
      if (verts.length >= 3) {
        const first = verts[0];
        const dist = map.latLngToLayerPoint(L.latLng(first)).distanceTo(
          map.latLngToLayerPoint(e.latlng),
        );
        if (dist < 15) {
          // Complete
          onCompleteRef.current([...verts]);
          cleanup();
          container.style.cursor = "";
          return;
        }
      }

      verts.push(pt);

      // Add vertex marker
      const marker = L.marker(pt, {
        icon: L.divIcon({
          className: "",
          html: `<div style="width:8px;height:8px;background:${AREA_COLOR};border-radius:50%;border:1px solid ${CHART_SURFACE}"></div>`,
          iconSize: [8, 8],
          iconAnchor: [4, 4],
        }),
      }).addTo(map);
      markersRef.current.push(marker);

      // Update preview polyline
      if (polylineRef.current) map.removeLayer(polylineRef.current);
      if (verts.length >= 2) {
        polylineRef.current = L.polyline(verts, {
          color: AREA_COLOR,
          weight: 2,
          dashArray: "4 4",
          opacity: 0.7,
        }).addTo(map);
      }
    };

    const handleDblClick = (e: L.LeafletMouseEvent) => {
      L.DomEvent.stopPropagation(e);
      if (verticesRef.current.length >= 3) {
        onCompleteRef.current([...verticesRef.current]);
        cleanup();
        container.style.cursor = "";
      }
    };

    map.on("click", handleClick);
    map.on("dblclick", handleDblClick);
    map.doubleClickZoom.disable();

    return () => {
      map.off("click", handleClick);
      map.off("dblclick", handleDblClick);
      map.doubleClickZoom.enable();
      container.style.cursor = "";
      cleanup();
    };
  }, [active, map, cleanup]);

  return null;
}

// ── Search polygon overlay ───────────────────────────────────

function SearchPolygonOverlay({
  vertices,
  onClear,
}: {
  vertices: [number, number][];
  onClear: () => void;
}) {
  const tk = useTranslations("history.fleetCoverageMapInner");
  const map = useMap();
  const polygonRef = useRef<L.Polygon | null>(null);

  useEffect(() => {
    if (polygonRef.current) {
      map.removeLayer(polygonRef.current);
      polygonRef.current = null;
    }
    if (vertices.length >= 3) {
      polygonRef.current = L.polygon(vertices, {
        color: AREA_COLOR,
        weight: 2,
        fillColor: AREA_COLOR,
        fillOpacity: 0.1,
      }).addTo(map);
    }
    return () => {
      if (polygonRef.current) {
        map.removeLayer(polygonRef.current);
        polygonRef.current = null;
      }
    };
  }, [vertices, map]);

  if (vertices.length === 0) return null;

  return (
    <MapControl className="leaflet-top leaflet-right">
      <div
        className="leaflet-control flex items-center gap-1 rounded-md bg-bg-secondary py-1 pr-1 pl-3 text-xs text-text-primary shadow-popover"
        style={{ marginTop: 8, marginRight: 8 }}
      >
        {tk("searchPolygonActive")}
        <Button variant="ghost" size="sm" onClick={onClear}>{tk("clear")}</Button>
      </div>
    </MapControl>
  );
}

function flightColor(idx: number): string {
  return SERIES_COLORS[idx % SERIES_COLORS.length];
}

// ── Main component ───────────────────────────────────────────

interface FleetCoverageMapInnerProps {
  records: FlightRecord[];
  /** Receives the flights inside the drawn area, or null when it is cleared. */
  onPolygonFilter?: (matchingIds: Set<string> | null) => void;
}

export default function FleetCoverageMapInner({
  records,
  onPolygonFilter,
}: FleetCoverageMapInnerProps) {
  const tk = useTranslations("history.fleetCoverageMapInner");
  const [showHeat, setShowHeat] = useState(true);
  const [showPaths, setShowPaths] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [searchPoly, setSearchPoly] = useState<[number, number][]>([]);

  // Build heatmap points from all paths
  const heatPoints = useMemo<[number, number, number][]>(() => {
    const pts: [number, number, number][] = [];
    for (const r of records) {
      if (!r.path) continue;
      for (const [lat, lon] of r.path) {
        pts.push([lat, lon, 0.5]); // intensity 0.5
      }
    }
    return pts;
  }, [records]);

  // Compute bounds
  const bounds = useMemo<L.LatLngBoundsExpression | null>(() => {
    const all: [number, number][] = [];
    for (const r of records) {
      if (r.path) all.push(...r.path);
      else if (r.takeoffLat !== undefined && r.takeoffLon !== undefined) {
        all.push([r.takeoffLat, r.takeoffLon]);
      }
    }
    if (all.length >= 2) return all;
    return null;
  }, [records]);

  // Nothing located yet: prefer a record's own path or takeoff point below.
  let center: [number, number] = DEFAULT_CENTER;
  for (const r of records) {
    if (r.path && r.path.length > 0) { center = r.path[0]; break; }
    if (r.takeoffLat !== undefined && r.takeoffLon !== undefined) {
      center = [r.takeoffLat, r.takeoffLon]; break;
    }
  }

  // Polygon search: find flights whose path crosses the polygon
  const handlePolygonComplete = useCallback(
    (vertices: [number, number][]) => {
      setSearchPoly(vertices);
      setDrawing(false);
      if (!onPolygonFilter) return;

      const matchingIds = new Set<string>();
      for (const r of records) {
        if (!r.path) continue;
        for (const [lat, lon] of r.path) {
          if (pointInPolygon([lat, lon], vertices)) {
            matchingIds.add(r.id);
            break;
          }
        }
      }
      onPolygonFilter(matchingIds);
    },
    [records, onPolygonFilter],
  );

  const handleClearPolygon = useCallback(() => {
    setSearchPoly([]);
    onPolygonFilter?.(null);
  }, [onPolygonFilter]);

  // Takeoff markers
  const takeoffIcon = useMemo(
    () =>
      L.divIcon({
        className: "",
        html: `<div style="width:6px;height:6px;background:${CHART_SUCCESS};border-radius:50%;border:1px solid ${CHART_SURFACE}"></div>`,
        iconSize: [6, 6],
        iconAnchor: [3, 3],
      }),
    [],
  );

  return (
    <div className="relative h-full w-full">
      {/* Layer toggles */}
      <div className="absolute top-2 left-12 z-[1000] flex gap-1">
        <Button variant={showHeat ? "primary" : "secondary"} size="sm" aria-pressed={showHeat} onClick={() => setShowHeat((v) => !v)}>
          {tk("heatmap")}
        </Button>
        <Button variant={showPaths ? "primary" : "secondary"} size="sm" aria-pressed={showPaths} onClick={() => setShowPaths((v) => !v)}>
          {tk("paths")}
        </Button>
        <Button
          variant={drawing ? "primary" : "secondary"}
          size="sm"
          onClick={() => {
            if (!drawing) handleClearPolygon();
            setDrawing(!drawing);
          }}
        >
          {tk(drawing ? "cancelDraw" : "searchArea")}
        </Button>
      </div>

      <MapContainer
        center={center}
        zoom={13}
        scrollWheelZoom
        className="h-full w-full bg-bg-tertiary"
      >
        <BasemapLayer />
        <HeatLayer points={heatPoints} show={showHeat} />
        {showPaths &&
          records.map((r, idx) =>
            r.path && r.path.length >= 2 ? (
              <Polyline
                key={r.id}
                positions={r.path}
                pathOptions={{
                  color: flightColor(idx),
                  weight: 2,
                  opacity: 0.6,
                }}
              />
            ) : null,
          )}
        {showPaths &&
          records.map((r) =>
            r.takeoffLat !== undefined && r.takeoffLon !== undefined ? (
              <Marker
                key={`to-${r.id}`}
                position={[r.takeoffLat, r.takeoffLon]}
                icon={takeoffIcon}
              />
            ) : null,
          )}
        <PolygonDrawTool onComplete={handlePolygonComplete} active={drawing} />
        {searchPoly.length >= 3 && (
          <SearchPolygonOverlay vertices={searchPoly} onClear={handleClearPolygon} />
        )}
        <FitToBounds bounds={bounds} padding={30} />
      </MapContainer>
    </div>
  );
}
