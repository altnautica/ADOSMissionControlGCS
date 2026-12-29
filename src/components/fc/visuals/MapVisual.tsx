"use client";

/**
 * @module fc/visuals/MapVisual
 * @description A small map beside a page of positions: named points that can
 * be dragged, areas, lines, and the vehicle. It frames each thing when it
 * first arrives, until the operator takes hold of the map.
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
/** Pixels kept free around what is framed; the zoom buttons and the hint take more. */
const ROOM = 32;
const ROOM_BUTTONS = 60;
const ROOM_HINT = 56;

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

/** Everything an area covers: a circle reaches past its one centre. */
function reach({ points, radius }: MapArea): readonly LatLng[] {
  if (radius === undefined || !points[0]) return points;
  const box = L.latLng(points[0][0], points[0][1]).toBounds(radius * 2);
  return [[box.getSouth(), box.getWest()], [box.getNorth(), box.getEast()]];
}

/**
 * Frames the vehicle while nothing else is known, then all that is drawn each
 * time something new arrives. Follows the pane's size.
 */
function Frame({ points, areas, lines, vehicle, foot }: {
  points: readonly MapPoint[];
  areas: readonly MapArea[];
  lines: readonly MapLine[];
  vehicle: LatLng | null;
  /** Pixels to keep free at the bottom. */
  foot: number;
}) {
  const map = useMap();
  const framed = useRef(new Set<string>());
  const touched = useRef(false);
  useEffect(() => {
    if (touched.current) return;
    const drawn = [
      ...points.map((p) => ({ id: `point ${p.id}`, at: [p.at] })),
      ...areas.map((a) => ({ id: `area ${a.id}`, at: reach(a) })),
      ...lines.map((l) => ({ id: `line ${l.id}`, at: l.points })),
    ].filter(({ at }) => at.length > 0);
    const content = drawn.length > 0 ? drawn : vehicle && framed.current.size === 0 ? [{ id: "vehicle", at: [vehicle] }] : [];
    if (content.every(({ id }) => framed.current.has(id))) return;
    for (const { id } of content) framed.current.add(id);
    map.fitBounds(
      L.latLngBounds(content.flatMap(({ at }) => at.map(([lat, lon]): [number, number] => [lat, lon]))),
      { paddingTopLeft: [ROOM_BUTTONS, ROOM], paddingBottomRight: [ROOM, foot], maxZoom: CLOSE, animate: false },
    );
  }, [map, points, areas, lines, vehicle, foot]);
  useEffect(() => {
    // On the way down: a pin keeps its press from reaching the map.
    const box = map.getContainer();
    const touch = () => { touched.current = true; };
    const signs = ["pointerdown", "wheel", "keydown"] as const;
    for (const sign of signs) box.addEventListener(sign, touch, { capture: true, passive: true });
    return () => {
      for (const sign of signs) box.removeEventListener(sign, touch, { capture: true });
    };
  }, [map]);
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
  const nowhere = !vehicle && points.length === 0 && areas.every((a) => a.points.length === 0) && lines.every((l) => l.points.length === 0);
  return (
    <div className="relative isolate min-h-[220px] overflow-hidden rounded-md" role="group" aria-label={t("label", { count: points.length })}>
      <MapContainer center={[0, 0]} zoom={2} zoomSnap={0.25} className="absolute inset-0" attributionControl={false}>
        <BasemapLayer />
        <Frame points={points} areas={areas} lines={lines} vehicle={vehicle} foot={hint ? ROOM_HINT : ROOM} />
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
      {nowhere && <p className="pointer-events-none absolute inset-0 z-[500] grid place-items-center text-xs text-text-secondary">{t("nowhere")}</p>}
    </div>
  );
}
