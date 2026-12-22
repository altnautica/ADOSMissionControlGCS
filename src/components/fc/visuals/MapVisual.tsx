"use client";

/**
 * @module fc/visuals/MapVisual
 * @description A small map beside a page of positions: named points that can
 * be dragged, areas, lines, and the vehicle. It frames what it shows once and
 * leaves the view alone after.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import L from "leaflet";
import { Circle, CircleMarker, MapContainer, Marker, Polygon, Polyline, useMap, useMapEvents } from "react-leaflet";
import { BasemapLayer } from "@/components/map/BasemapLayer";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import "leaflet/dist/leaflet.css";

export type LatLng = readonly [lat: number, lon: number];

export interface MapPoint {
  id: string;
  at: LatLng;
  /** One or two characters on the pin. */
  label: string;
  selected?: boolean;
  onMove?: (at: LatLng) => void;
  onSelect?: () => void;
}

export interface MapArea {
  id: string;
  /** Corners, or the one centre of a circle. */
  points: readonly LatLng[];
  /** Metres; makes the area a circle. */
  radius?: number;
  tone: "keep" | "avoid";
  selected?: boolean;
}

export interface MapLine {
  id: string;
  points: readonly LatLng[];
  dashed?: boolean;
}

const TONE = { keep: "var(--color-status-success)", avoid: "var(--color-status-error)" };
const CLOSE = 16;

function pin(label: string, selected: boolean): L.DivIcon {
  const face = document.createElement("span");
  face.textContent = label;
  face.className = `grid size-6 place-items-center rounded-full border-2 border-on-media text-xs font-semibold ${selected ? "bg-accent-primary text-accent-foreground" : "bg-media text-on-media"}`;
  return L.divIcon({ className: "", iconSize: [24, 24], iconAnchor: [12, 12], html: face });
}

function PointMarker({ point }: { point: MapPoint }) {
  const { label, selected = false, onMove, onSelect } = point;
  const icon = useMemo(() => pin(label, selected), [label, selected]);
  return (
    <Marker
      position={[point.at[0], point.at[1]]}
      icon={icon}
      draggable={onMove !== undefined}
      eventHandlers={{
        click: () => onSelect?.(),
        dragstart: () => onSelect?.(),
        dragend: (e) => {
          const { lat, lng } = (e.target as L.Marker).getLatLng();
          onMove?.([lat, lng]);
        },
      }}
    />
  );
}

/** Frames the content the first time there is any, and follows the pane's size. */
function Frame({ content }: { content: readonly LatLng[] }) {
  const map = useMap();
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || content.length === 0) return;
    framed.current = true;
    map.fitBounds(L.latLngBounds(content.map(([lat, lon]) => [lat, lon])), { padding: [32, 32], maxZoom: CLOSE, animate: false });
  }, [map, content]);
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function Press({ onPress }: { onPress: (at: LatLng) => void }) {
  useMapEvents({ click: (e) => onPress([e.latlng.lat, e.latlng.lng]) });
  return null;
}

export function MapVisual({ points = [], areas = [], lines = [], onPress, hint }: {
  points?: readonly MapPoint[];
  areas?: readonly MapArea[];
  lines?: readonly MapLine[];
  /** A press on the bare map. */
  onPress?: (at: LatLng) => void;
  /** What a press does now. */
  hint?: string;
}) {
  const t = useTranslations("fcVisuals.map");
  const position = useFreshTelemetry("position");
  const vehicle: LatLng | null = position && (position.lat !== 0 || position.lon !== 0) ? [position.lat, position.lon] : null;
  const drawn: LatLng[] = [...points.map((p) => p.at), ...areas.flatMap((a) => a.points), ...lines.flatMap((l) => l.points)];
  const content = drawn.length > 0 ? drawn : vehicle ? [vehicle] : [];
  return (
    <div className="relative isolate min-h-[220px] overflow-hidden rounded-md" role="group" aria-label={t("label", { count: points.length })}>
      <MapContainer center={[0, 0]} zoom={2} className="absolute inset-0" attributionControl={false}>
        <BasemapLayer />
        <Frame content={content} />
        {onPress && <Press onPress={onPress} />}
        {areas.map((area) => {
          const style = { color: TONE[area.tone], weight: area.selected ? 3 : 1.5, fillOpacity: area.selected ? 0.22 : 0.1, interactive: false };
          const corners = area.points.map(([lat, lon]): [number, number] => [lat, lon]);
          if (area.radius !== undefined) return corners[0] && <Circle key={area.id} center={corners[0]} radius={area.radius} pathOptions={style} />;
          return corners.length > 1 && <Polygon key={area.id} positions={corners} pathOptions={style} />;
        })}
        {lines.map((line) => (
          <Polyline
            key={line.id}
            positions={line.points.map(([lat, lon]): [number, number] => [lat, lon])}
            pathOptions={{ color: "var(--color-accent-primary)", weight: 3, dashArray: line.dashed ? "6 6" : undefined, interactive: false }}
          />
        ))}
        {vehicle && (
          <CircleMarker
            center={[vehicle[0], vehicle[1]]}
            radius={6}
            pathOptions={{ color: "var(--color-media)", weight: 2, fillColor: "var(--color-status-success)", fillOpacity: 1, interactive: false }}
          />
        )}
        {points.map((point) => <PointMarker key={point.id} point={point} />)}
      </MapContainer>
      {hint && <p className="pointer-events-none absolute inset-x-2 bottom-2 z-[500] rounded-md bg-bg-primary/85 px-2 py-1 text-center text-xs text-text-primary">{hint}</p>}
      {content.length === 0 && <p className="pointer-events-none absolute inset-0 z-[500] grid place-items-center text-xs text-text-secondary">{t("nowhere")}</p>}
    </div>
  );
}
