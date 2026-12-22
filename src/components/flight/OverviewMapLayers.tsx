"use client";

/**
 * @module flight/OverviewMapLayers
 * @description The parts of the flight map that move with telemetry: the
 * selected vehicle with its guidance lines, the rest of the fleet, and the two
 * readouts over the map. Each subscribes to what it draws, so a position
 * update never renders the map around them.
 * @license GPL-3.0-only
 */

import { memo, useMemo } from "react";
import { Marker, Polyline, Popup, Tooltip } from "react-leaflet";
import L from "leaflet";
import { useTranslations } from "next-intl";
import { MapFollower } from "@/components/map/MapFollower";
import { useFreshTelemetry, useTelemetryLatest } from "@/hooks/use-telemetry-latest";
import { knownRemainingPct } from "@/lib/battery";
import { VEHICLE_ZOOM } from "@/lib/map-constants";
import { GPS_FIX_LABELS, projectByBearing } from "@/lib/drawing/geo-utils";
import { isFresh } from "@/lib/telemetry/freshness";
import type { DroneStatus, PositionData } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDroneManager } from "@/stores/drone-manager";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import { fleetFieldsEqual, selectFleet, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useTelemetryStore } from "@/stores/telemetry-store";
import { useGuidanceLine, useGuidancePathOptions } from "./use-guidance-line";

type LatLon = [number, number];

/** The surface every control floating over the map sits on. */
export const MAP_CHIP =
  "pointer-events-auto rounded-md border border-border-default bg-bg-secondary/90 text-2xs text-text-secondary shadow-popover backdrop-blur-md";

// ── Drone marker colors per status ──────────────────────────

/** Marker fill per fleet status, as theme tokens (the icon is HTML, so the
 * colour is applied through a style attribute and resolves per theme). */
const STATUS_COLORS: Record<string, string> = {
  online: "var(--alt-status-success)",
  in_mission: "var(--alt-accent-primary)",
  idle: "var(--alt-text-secondary)",
  returning: "var(--alt-status-warning)",
  maintenance: "var(--alt-status-error)",
  offline: "var(--alt-text-tertiary)",
};
const STATUS_COLOR_UNKNOWN = STATUS_COLORS.idle;
const SELECTED_DRONE_COLOR = "var(--gcs-hud-green)";

/** Heading step the marker icons are cached at; finer turns are not visible. */
const ICON_HEADING_STEP_DEG = 5;
const droneIconCache = new Map<string, L.DivIcon>();

/**
 * SVG arrow icon for a drone marker, rotated by heading. Cached per heading
 * step, colour and size: a new icon object makes react-leaflet rebuild the
 * marker's DOM, which at telemetry rate across a fleet is the whole cost.
 * `color` is any CSS colour, including a `var(--token)`.
 */
function droneIcon(heading: number, color: string, size: number): L.DivIcon {
  const step = Math.round(heading / ICON_HEADING_STEP_DEG) * ICON_HEADING_STEP_DEG;
  const bucket = ((step % 360) + 360) % 360;
  const key = `${bucket}|${color}|${size}`;
  let icon = droneIconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: "",
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="transform:rotate(${bucket}deg)">
      <polygon points="12,2 20,20 12,16 4,20" style="fill:${color};stroke:${color}" fill-opacity="0.9" stroke-width="1"/>
    </svg>`,
    });
    droneIconCache.set(key, icon);
  }
  return icon;
}

/** 0,0 is the autopilot's "no position estimate yet", not a place. */
function located(position: PositionData | undefined): LatLon | null {
  return position && position.lat !== 0 && position.lon !== 0 ? [position.lat, position.lon] : null;
}

/** The selected vehicle's position right now, if it has a live one. */
export function freshVehiclePosition(): LatLon | null {
  const latest = useTelemetryStore.getState().position.latest();
  return latest && isFresh(latest.timestamp, Date.now()) ? located(latest) : null;
}

/**
 * The selected vehicle's live position, or null. The rings keep the last
 * sample after the link dies, and a frozen fix must not read as live. The
 * tuple changes only when the vehicle moves.
 */
function useVehiclePosition(): LatLon | null {
  const fix = located(useFreshTelemetry("position"));
  const lat = fix?.[0];
  const lon = fix?.[1];
  return useMemo(() => (lat !== undefined && lon !== undefined ? [lat, lon] : null), [lat, lon]);
}

/** A line from the vehicle along a bearing, in the operator's guidance style. */
function GuidanceVector({ kind, from, bearing }: { kind: "hdg" | "trackWp" | "tgtHdg"; from: LatLon; bearing: number }) {
  const guide = useGuidanceLine(kind);
  const pathOptions = useGuidancePathOptions(guide);
  const { length } = guide;
  const line = useMemo(
    () => [from, projectByBearing(from[0], from[1], bearing, length)] as [LatLon, LatLon],
    [from, bearing, length],
  );
  return guide.enabled ? <Polyline positions={line} pathOptions={pathOptions} /> : null;
}

/** The selected vehicle and its guidance lines; the map follows it when asked. */
export function VehicleLayer({ follow }: { follow: boolean }) {
  const position = useVehiclePosition();
  const heading = useFreshTelemetry("position")?.heading ?? 0;
  const nav = useFreshTelemetry("navController");
  return (
    <>
      <MapFollower position={position} follow={follow} openZoom={VEHICLE_ZOOM} />
      {position && (
        <>
          <GuidanceVector kind="hdg" from={position} bearing={heading} />
          {nav && <GuidanceVector kind="trackWp" from={position} bearing={nav.targetBearing} />}
          {nav && <GuidanceVector kind="tgtHdg" from={position} bearing={nav.navBearing} />}
          <Marker position={position} icon={droneIcon(heading, SELECTED_DRONE_COLOR, 24)} />
        </>
      )}
    </>
  );
}

const FLEET_LAYER_EQUAL = fleetFieldsEqual(["name", "status", "position", "battery"]);

/** Every other vehicle with a position, smaller and coloured by status. */
export function FleetLayer({ labels }: { labels: boolean }) {
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const fleet = useFleetDrones(selectFleet, FLEET_LAYER_EQUAL);
  const profiles = useDroneMetadataStore((s) => s.profiles);
  return fleet.map((drone) => {
    const { position } = drone;
    if (drone.id === selectedDroneId || !position || position.lat === 0) return null;
    return (
      <FleetMarker
        key={drone.id}
        name={profiles[drone.id]?.displayName ?? drone.name}
        lat={position.lat}
        lon={position.lon}
        heading={position.heading ?? 0}
        status={drone.status}
        remaining={knownRemainingPct(drone.battery?.remaining)}
        label={labels}
      />
    );
  });
}

interface FleetMarkerProps {
  name: string;
  lat: number;
  lon: number;
  heading: number;
  status: DroneStatus;
  remaining: number | null;
  label: boolean;
}

const FleetMarker = memo(function FleetMarker({ name, lat, lon, heading, status, remaining, label }: FleetMarkerProps) {
  const icon = droneIcon(heading, STATUS_COLORS[status] ?? STATUS_COLOR_UNKNOWN, 18);
  return (
    <Marker position={[lat, lon]} icon={icon}>
      {/* Its name on the map: another aircraft close by must not read as a
          second marker of the selected one. */}
      {label && (
        <Tooltip permanent direction="bottom" offset={[0, 8]} className="map-label">
          {name}
        </Tooltip>
      )}
      <Popup>
        <div
          className="text-xs"
          style={{
            color: "var(--alt-text-primary)",
            background: "var(--alt-bg-secondary)",
            padding: "4px 8px",
            margin: "-8px -12px",
          }}
        >
          <strong>{name}</strong>
          <br />
          {status}
          {remaining !== null && ` | ${Math.round(remaining)}%`}
        </div>
      </Popup>
    </Marker>
  );
});

function fixTone(fixType: number | undefined): string {
  if (fixType === undefined) return "text-text-tertiary";
  if (fixType >= 3) return "text-status-success";
  return fixType >= 2 ? "text-status-warning" : "text-status-error";
}

/** The GPS fix, and a notice under it while there is no live position: never
 * over the centre of the map, which stays clear for the vehicle and route. */
export function FixChips() {
  const t = useTranslations("flightMap");
  const gps = useFreshTelemetry("gps");
  const position = useVehiclePosition();
  const fresh = useFreshTelemetry("position");
  // Something was received but none of it is current: the link went quiet.
  const stale = useTelemetryLatest("position") !== undefined && fresh === undefined;
  const fixType = gps?.fixType;
  const fix = fixType === undefined ? "--" : (GPS_FIX_LABELS[fixType] ?? t("fixType", { type: fixType }));
  return (
    <>
      <span className={cn(MAP_CHIP, "px-2 py-1 font-medium tabular-nums", fixTone(fixType))}>
        {t("gps", { fix, count: gps?.satellites ?? "--" })}
      </span>
      {!position && (
        <span className={cn(MAP_CHIP, "px-2 py-1 font-semibold")} data-testid="map-no-position">
          {stale ? t("positionStale") : t("noFix")}
        </span>
      )}
    </>
  );
}

export function CoordinatesChip() {
  const position = useVehiclePosition();
  if (!position) return <span />;
  return (
    <span className={cn(MAP_CHIP, "px-2 py-1 tabular-nums")} data-testid="map-coordinates">
      {position[0].toFixed(6)}, {position[1].toFixed(6)}
    </span>
  );
}
